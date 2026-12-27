#include "ankink/http_server.hpp"
#include "ankink/orientation.hpp"
#include "ankink/update_checker.hpp"

#include <arpa/inet.h>
#include <sqlite3.h>
#include <atomic>
#include <chrono>
#include <csignal>
#include <cstring>
#include <future>
#include <fstream>
#include <iostream>
#include <limits>
#include <netinet/in.h>
#include <sstream>
#include <stdexcept>
#include <string>
#include <sys/socket.h>
#include <thread>
#include <unistd.h>

namespace {
using namespace std::chrono_literals;

struct Response {
  int status{};
  std::string body;
};

void require(bool condition, const char *message) {
  if (!condition) throw std::runtime_error(message);
}

Response request(std::uint16_t port, const std::string &method,
                 const std::string &target, const std::string &body = {}) {
  const int socket = ::socket(AF_INET, SOCK_STREAM, 0);
  if (socket < 0) throw std::runtime_error("test socket failed");
  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  address.sin_port = htons(port);
  if (::connect(socket, reinterpret_cast<sockaddr *>(&address), sizeof(address)) != 0) {
    ::close(socket);
    throw std::runtime_error(std::string("test connect failed: ") + std::strerror(errno));
  }
  const std::string wire = method + " " + target + " HTTP/1.1\r\nHost: 127.0.0.1\r\n" +
    "Content-Type: application/x-www-form-urlencoded\r\nContent-Length: " +
    std::to_string(body.size()) + "\r\nConnection: close\r\n\r\n" + body;
  std::size_t sent = 0;
  while (sent < wire.size()) {
    const auto count = ::send(socket, wire.data() + sent, wire.size() - sent, 0);
    if (count <= 0) { ::close(socket); throw std::runtime_error("test send failed"); }
    sent += static_cast<std::size_t>(count);
  }
  std::string received;
  char buffer[4096];
  for (;;) {
    const auto count = ::recv(socket, buffer, sizeof(buffer), 0);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) break;
    received.append(buffer, static_cast<std::size_t>(count));
  }
  ::close(socket);
  Response response;
  const auto first_space = received.find(' ');
  if (first_space != std::string::npos) response.status = std::stoi(received.substr(first_space + 1, 3));
  const auto split = received.find("\r\n\r\n");
  if (split != std::string::npos) response.body = received.substr(split + 4);
  return response;
}

class RunningServer {
public:
  explicit RunningServer(ankink::ServerOptions options) : server_(std::move(options)) {
    thread_ = std::thread([this] {
      try { server_.run(); } catch (...) { failure_ = std::current_exception(); }
    });
    const auto deadline = std::chrono::steady_clock::now() + 3s;
    while (!server_.bound_port() && std::chrono::steady_clock::now() < deadline)
      std::this_thread::sleep_for(5ms);
    if (!server_.bound_port()) {
      shutdown();
      throw std::runtime_error("server did not start");
    }
  }

  ~RunningServer() {
    server_.stop();
    if (thread_.joinable()) thread_.join();
  }
  RunningServer(const RunningServer &) = delete;
  RunningServer &operator=(const RunningServer &) = delete;

  std::uint16_t port() const { return server_.bound_port(); }

  void shutdown() {
    server_.stop();
    if (thread_.joinable()) thread_.join();
    if (failure_) {
      const auto failure = failure_;
      failure_ = nullptr;
      std::rethrow_exception(failure);
    }
  }

private:
  ankink::HttpServer server_;
  std::thread thread_;
  std::exception_ptr failure_;
};

ankink::ServerOptions options() {
  static std::atomic<unsigned> sequence{0};
  ankink::ServerOptions result;
  result.port = 0;
  result.simulator = true;
  result.collection_path = "/tmp/ankink-http-server-test-missing/collection.anki2";
  result.data_dir = "/tmp/ankink-http-server-test-" +
    std::to_string(static_cast<long long>(::getpid())) + "-" +
    std::to_string(sequence.fetch_add(1));
  return result;
}

void remove_state_directory(const std::string &directory) {
  ::unlink((directory + "/state.conf").c_str());
  ::unlink((directory + "/state.conf.tmp").c_str());
  ::rmdir(directory.c_str());
}

void settings_are_daemon_persisted() {
  const auto configured = options();
  {
    RunningServer server(configured);
    const auto defaults = request(server.port(), "GET", "/api/settings");
    require(defaults.status == 200, "settings defaults status");
    require(defaults.body.find(R"("cardFont":"Bookerly")") != std::string::npos,
            "settings default card font");
    require(defaults.body.find(R"("pendingReviews":0)") != std::string::npos,
            "settings default pending reviews");
    require(defaults.body.find(R"("rotationMode":"auto")") != std::string::npos,
            "settings default auto rotation");
    require(request(server.port(), "POST", "/api/settings",
                    "key=cardFont&value=Amazon%20Ember").status == 200,
            "save card font setting");
    require(request(server.port(), "POST", "/api/settings",
                    "key=fontScale&value=1.25").status == 200,
            "save font scale setting");
    require(request(server.port(), "POST", "/api/settings",
                    "key=rotationMode&value=locked").status == 200,
            "save rotation mode setting");
    require(request(server.port(), "POST", "/api/settings",
                    "key=unknown&value=x").status == 400,
            "reject unknown setting");
  }
  {
    RunningServer server(configured);
    const auto restored = request(server.port(), "GET", "/api/settings");
    require(restored.body.find(R"("cardFont":"Amazon Ember")") != std::string::npos,
            "restore card font setting");
    require(restored.body.find(R"("fontScale":"1.25")") != std::string::npos,
            "restore font scale setting");
    require(restored.body.find(R"("rotationMode":"locked")") != std::string::npos,
            "restore rotation mode setting");
  }
  remove_state_directory(configured.data_dir);
}

void app_state_tracks_reviews() {
  const auto configured = options();
  {
    ankink::AppState state(configured.data_dir);
    state.record_answer();
    state.record_answer();
    require(state.pending_reviews() == 2, "record pending answers");
  }
  {
    ankink::AppState state(configured.data_dir);
    require(state.pending_reviews() == 2, "restore pending answers");
    state.record_undo();
    require(state.pending_reviews() == 1, "undo pending answer");
    state.record_sync();
    require(state.pending_reviews() == 0, "sync clears pending answers");
  }
  remove_state_directory(configured.data_dir);
}

void removed_input_endpoints_are_not_registered() {
  RunningServer server(options());
  require(request(server.port(), "GET", "/api/input").status == 404,
          "removed input endpoint must not be registered");
  require(request(server.port(), "POST", "/api/input/clear").status == 404,
          "removed input clear endpoint must not be registered");
  require(request(server.port(), "POST", "/api/simulator/input",
                  "action=forward").status == 404,
          "removed simulator input endpoint must not be registered");
}

void card_action_endpoint_is_registered() {
  RunningServer server(options());
  const auto response = request(server.port(), "POST", "/api/card-action",
                                "card=0&token=0&action=flag-red");
  require(response.status == 200, "card action endpoint status");
  require(response.body.find("No collection is open") != std::string::npos,
          "card action endpoint did not reach the collection handler");
}

void collection_requests_are_serialized() {
  auto configured = options();
  configured.collection_operation_delay = 150ms;
  RunningServer server(std::move(configured));
  std::promise<void> start;
  const auto gate = start.get_future().share();
  auto first = std::async(std::launch::async, [&] { gate.wait(); return request(server.port(), "GET", "/api/status"); });
  auto second = std::async(std::launch::async, [&] { gate.wait(); return request(server.port(), "GET", "/api/decks"); });
  const auto before = std::chrono::steady_clock::now();
  start.set_value();
  const auto first_response = first.get();
  const auto second_response = second.get();
  const auto elapsed = std::chrono::steady_clock::now() - before;
  require(first_response.status != 0 && second_response.status != 0,
          "serialized collection responses");
  require(elapsed >= 250ms, "collection operations must not overlap");
}

void update_status_is_non_blocking_and_dismissible() {
  auto configured = options();
  configured.update_checks_enabled = true;
  std::atomic<unsigned> checks{0};
  std::atomic<bool> payload_valid{true};
  configured.device_telemetry = [] {
    return ankink::DeviceTelemetry{
        "Test Kindle", "5.test", "3.test", "arm-test"};
  };
  configured.update_poster =
      [&](const std::string &endpoint, const std::string &body,
          std::string &response) {
        if (endpoint !=
                "https://telemetry.nimamo.workers.dev/api/v1/check" ||
            body.find(R"("app":"ankink")") == std::string::npos ||
            body.find(R"("appVersion":"0.5.1")") == std::string::npos ||
            body.find(R"("deviceModel":"Test Kindle")") ==
                std::string::npos ||
            body.find(R"("buildType":"development")") ==
                std::string::npos)
          payload_valid.store(false);
        checks.fetch_add(1);
        response = R"({"checked":true,"currentVersion":"0.5.1","latestVersion":"0.5.2"})";
        return true;
      };

  std::string first_id;
  {
    RunningServer server(configured);
    Response status;
    for (int i = 0; i < 100; ++i) {
      status = request(server.port(), "GET", "/api/update-status");
      if (status.body.find(R"("checked":true)") != std::string::npos) break;
      std::this_thread::sleep_for(5ms);
    }
    require(status.status == 200 &&
                status.body.find(R"("updateAvailable":true)") !=
                    std::string::npos &&
                status.body.find(R"("dismissed":false)") !=
                    std::string::npos,
            "newer update is exposed through the local API");
    require(request(server.port(), "POST",
                    "/api/update-status/dismiss").body.find(
                        R"("dismissed":true)") != std::string::npos,
            "newer version can be dismissed");
  }
  {
    std::ifstream input(configured.data_dir + "/install-id");
    std::getline(input, first_id);
  }
  require(first_id.size() == 36, "random installation UUID is persisted");
  {
    RunningServer server(configured);
    Response status;
    for (int i = 0; i < 100; ++i) {
      status = request(server.port(), "GET", "/api/update-status");
      if (status.body.find(R"("checked":true)") != std::string::npos) break;
      std::this_thread::sleep_for(5ms);
    }
    require(status.body.find(R"("dismissed":true)") != std::string::npos,
            "dismissal remains scoped to the reported target version");
  }
  std::string second_id;
  {
    std::ifstream input(configured.data_dir + "/install-id");
    std::getline(input, second_id);
  }
  require(payload_valid.load() && checks.load() == 2,
          "each backend start sends one valid asynchronous check");
  require(second_id == first_id,
          "the app-specific random installation UUID is reused");
  ::unlink((configured.data_dir + "/install-id").c_str());
  ::unlink((configured.data_dir + "/dismissed-update-version").c_str());
  remove_state_directory(configured.data_dir);
}

void sync_and_login_errors_are_logged_sanitized() {
  const std::string sanitized = ankink::sanitize_sync_log_message(
      "failed\n\thkey=abc123SECRET password=\"p@ss\" token:tok_999 "
      "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload "
      "host-key=hk_val");
  require(sanitized.find('\n') == std::string::npos &&
              sanitized.find('\t') == std::string::npos,
          "sanitized log strips control characters");
  require(sanitized.find("abc123SECRET") == std::string::npos &&
              sanitized.find("p@ss") == std::string::npos &&
              sanitized.find("tok_999") == std::string::npos &&
              sanitized.find("eyJhbGciOiJIUzI1NiJ9") == std::string::npos &&
              sanitized.find("hk_val") == std::string::npos,
          "sanitized log redacts sensitive fields");
  require(sanitized.find("[REDACTED]") != std::string::npos,
          "sanitized log inserts [REDACTED] marker");
  const std::string long_msg(900, 'x');
  const std::string truncated = ankink::sanitize_sync_log_message(long_msg);
  require(truncated.size() <= 512 &&
              truncated.find("... [truncated]") != std::string::npos,
          "sanitized log truncates oversized messages");

  std::ostringstream captured;
  std::streambuf *original = std::cerr.rdbuf(captured.rdbuf());
  struct RestoreCerr {
    std::streambuf *buf;
    ~RestoreCerr() { std::cerr.rdbuf(buf); }
  } restore{original};

  RunningServer server(options());
  const auto login_res = request(
      server.port(), "POST", "/api/auth/login",
      "username=synthetic_alice&password=synthetic_pw_secret");
  const auto sync_res = request(server.port(), "POST", "/api/sync");
  const auto full_res =
      request(server.port(), "POST", "/api/sync/full-download");
  require(login_res.status == 200 && sync_res.status == 200 &&
              full_res.status == 200,
          "sync and login endpoints respond with 200 JSON errors");

  const std::string logs = captured.str();
  require(logs.find("AnkINK sync error (/api/auth/login, ") !=
                  std::string::npos &&
              logs.find("AnkINK sync error (/api/sync, ") !=
                  std::string::npos &&
              logs.find("AnkINK sync error (/api/sync/full-download, ") !=
                  std::string::npos &&
              logs.find("ms): This build does not include AnkiWeb sync") !=
                  std::string::npos,
          "sync and login errors are logged with endpoint and elapsed time");
  require(logs.find("synthetic_alice") == std::string::npos &&
              logs.find("synthetic_pw_secret") == std::string::npos,
          "login credentials are never written to stderr logs");
}

void media_sync_setting_and_storage_preflight() {
  std::string preflight_error;
  require(ankink::check_storage_preflight(
              "/tmp/ankink-preflight-test/collection.anki2", "/tmp",
              1024ULL, 1024ULL, preflight_error) &&
              preflight_error.empty(),
          "storage preflight passes when free space exceeds threshold");
  require(!ankink::check_storage_preflight(
              "/tmp/ankink-preflight-test/collection.anki2", "/tmp",
              std::numeric_limits<std::uint64_t>::max(), 0, preflight_error) &&
              preflight_error.find("[storage_preflight]") != std::string::npos,
          "storage preflight fails with actionable message when collection storage is low");

  auto configured = options();
  configured.min_collection_free_bytes =
      std::numeric_limits<std::uint64_t>::max();
  {
    RunningServer server(configured);
    const auto defaults = request(server.port(), "GET", "/api/settings");
    require(defaults.status == 200 &&
                defaults.body.find(R"("syncMedia":false)") != std::string::npos,
            "syncMedia defaults to false");
    require(request(server.port(), "POST", "/api/settings",
                    "key=syncMedia&value=yes").status == 400,
            "reject invalid syncMedia value");

    // Default card-only sync (syncMedia=0) bypasses media storage preflight.
    const auto card_only = request(server.port(), "POST", "/api/sync");
    require(card_only.status == 200 &&
                card_only.body.find("[storage_preflight]") ==
                    std::string::npos &&
                card_only.body.find("This build does not include AnkiWeb sync") !=
                    std::string::npos,
            "card-only sync is decoupled from media storage preflight");

    // Dedicated /api/sync/media and full-download enforce storage preflight.
    const auto media_blocked =
        request(server.port(), "POST", "/api/sync/media");
    require(media_blocked.status == 200 &&
                media_blocked.body.find("[storage_preflight]") !=
                    std::string::npos,
            "/api/sync/media enforces storage preflight");
    const auto full_blocked =
        request(server.port(), "POST", "/api/sync/full-download");
    require(full_blocked.status == 200 &&
                full_blocked.body.find("[storage_preflight]") !=
                    std::string::npos,
            "/api/sync/full-download enforces storage preflight");

    // Enabling syncMedia persists and triggers preflight on /api/sync.
    require(request(server.port(), "POST", "/api/settings",
                    "key=syncMedia&value=1").status == 200,
            "enable syncMedia setting");
    const auto with_media_blocked =
        request(server.port(), "POST", "/api/sync");
    require(with_media_blocked.status == 200 &&
                with_media_blocked.body.find("[storage_preflight]") !=
                    std::string::npos,
            "/api/sync enforces storage preflight when syncMedia is enabled");
  }
  {
    configured.min_collection_free_bytes = 1024ULL;
    configured.min_data_free_bytes = 1024ULL;
    RunningServer server(configured);
    const auto restored = request(server.port(), "GET", "/api/settings");
    require(restored.body.find(R"("syncMedia":true)") != std::string::npos,
            "syncMedia setting persists across restarts");
    const auto media_reaches_backend =
        request(server.port(), "POST", "/api/sync/media");
    require(media_reaches_backend.status == 200 &&
                media_reaches_backend.body.find(
                    "This build does not include AnkiWeb sync") !=
                    std::string::npos,
            "/api/sync/media reaches collection backend when preflight passes");
  }
  remove_state_directory(configured.data_dir);
}

void clean_shutdown_closes_collection() {
  auto configured = options();
  const std::string collection_path =
      "/tmp/ankink-http-shutdown-test-" +
      std::to_string(static_cast<long long>(::getpid())) + ".anki2";
  ::unlink(collection_path.c_str());
  ::unlink((collection_path + "-wal").c_str());
  ::unlink((collection_path + "-shm").c_str());

  sqlite3 *db = nullptr;
  require(sqlite3_open(collection_path.c_str(), &db) == SQLITE_OK,
          "create shutdown test SQLite collection");
  char *sql_error = nullptr;
  const int created = sqlite3_exec(
      db,
      "PRAGMA journal_mode=WAL;"
      "CREATE TABLE decks(id INTEGER PRIMARY KEY, name TEXT NOT NULL);"
      "INSERT INTO decks VALUES(1, 'Shutdown Deck');",
      nullptr, nullptr, &sql_error);
  if (sql_error) sqlite3_free(sql_error);
  sqlite3_close(db);
  require(created == SQLITE_OK, "seed shutdown test SQLite collection");

  configured.collection_path = collection_path;
  std::ostringstream captured_out;
  auto *original_out = std::cout.rdbuf(captured_out.rdbuf());
  try {
    RunningServer server(configured);
    const auto status = request(server.port(), "GET", "/api/status");
    require(status.status == 200 &&
                status.body.find(R"("collectionOpen":true)") !=
                    std::string::npos,
            "shutdown test server opened collection");
    const auto quit = request(server.port(), "POST", "/api/quit");
    require(quit.status == 200 &&
                quit.body.find(R"("type":"quitting")") != std::string::npos,
            "/api/quit acknowledges shutdown");
    server.shutdown();
  } catch (...) {
    std::cout.rdbuf(original_out);
    ::unlink(collection_path.c_str());
    ::unlink((collection_path + "-wal").c_str());
    ::unlink((collection_path + "-shm").c_str());
    remove_state_directory(configured.data_dir);
    throw;
  }
  std::cout.rdbuf(original_out);
  require(captured_out.str().find("AnkINK collection closed cleanly.") !=
              std::string::npos,
          "HttpServer logs clean collection close on /api/quit shutdown");

  ::unlink(collection_path.c_str());
  ::unlink((collection_path + "-wal").c_str());
  ::unlink((collection_path + "-shm").c_str());
  remove_state_directory(configured.data_dir);
}

} // namespace

int main() {
#ifdef SIGPIPE
  std::signal(SIGPIPE, SIG_IGN);
#endif
  try {
    {
      std::vector<std::vector<std::string>> commands;
      const ankink::OrientationCommandRunner runner =
          [&commands](const std::vector<std::string> &arguments, std::string &) {
            commands.push_back(arguments);
            return true;
          };
      std::string error;
      require(ankink::apply_kindle_rotation("auto", runner, error),
              "apply Kindle auto rotation");
      require(commands.size() == 1 && commands[0].size() == 4 &&
                  commands[0][2] == "orientationLock" &&
                  commands[0][3] == "off",
              "auto rotation clears orientation lock");
      commands.clear();
      require(ankink::apply_kindle_rotation("locked", runner, error),
              "apply current-orientation lock");
      require(commands.size() == 1 && commands[0][3] == "current",
              "locked rotation captures current direction");
      commands.clear();
      require(!ankink::apply_kindle_rotation("sideways", runner, error) &&
                  commands.empty(),
              "invalid rotation does not invoke LIPC");
    }
    settings_are_daemon_persisted();
    app_state_tracks_reviews();
    removed_input_endpoints_are_not_registered();
    card_action_endpoint_is_registered();
    collection_requests_are_serialized();
    require(ankink::update_version_is_newer("0.4.0", "0.3.9") &&
                !ankink::update_version_is_newer("0.3.0", "0.3.0") &&
                !ankink::update_version_is_newer("0.4-beta", "0.3.0"),
            "strict semantic update version comparison");
    update_status_is_non_blocking_and_dismissible();
    sync_and_login_errors_are_logged_sanitized();
    media_sync_setting_and_storage_preflight();
    clean_shutdown_closes_collection();
    std::cout << "http server tests passed\n";
    return 0;
  } catch (const std::exception &error) {
    std::cerr << "http server test failed: " << error.what() << '\n';
    return 1;
  }
}
