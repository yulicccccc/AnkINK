#include "ankink/collection.hpp"

#include "ankink/anki_backend.h"

#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <sstream>
#include <sys/stat.h>
#include <unistd.h>
#include <utility>

namespace ankink {
namespace {

std::string take_json(char *value) {
  if (!value)
    return R"({"type":"error","message":"Anki backend returned no response"})";
  std::string result(value);
  ankink_anki_string_free(value);
  return result;
}

std::string take_optional_string(char *value) {
  if (!value)
    return {};
  std::string result(value);
  ankink_anki_string_free(value);
  return result;
}

std::string data_directory() {
  const char *configured = std::getenv("ANKINK_DATA_DIR");
  return configured && *configured ? configured : "/var/local/ankink";
}

std::string auth_record_path() { return data_directory() + "/auth-v1.conf"; }
std::string legacy_host_key_path() { return data_directory() + "/host-key"; }
std::string legacy_host_endpoint_path() { return data_directory() + "/host-key-endpoint"; }

struct AuthRecord {
  std::string server_type; // "ankiweb" or "custom"
  std::string endpoint;    // empty for "ankiweb", canonical URL for "custom"
  std::string host_key;
};

bool has_control_or_space(const std::string &value) {
  for (const unsigned char ch : value) {
    if (ch <= 0x20U || ch == 0x7fU)
      return true;
  }
  return false;
}

bool fsync_directory(const std::string &directory) {
  const int dfd = ::open(directory.c_str(), O_RDONLY | O_CLOEXEC);
  if (dfd < 0)
    return false;
  const bool ok = (::fsync(dfd) == 0);
  ::close(dfd);
  return ok;
}

bool read_auth_record(AuthRecord &out) {
  out = {};
  const int fd = ::open(auth_record_path().c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
  if (fd < 0)
    return false;
  struct stat st{};
  if (::fstat(fd, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size <= 0 || st.st_size > 4096) {
    ::close(fd);
    return false;
  }
  std::string content(static_cast<std::size_t>(st.st_size), '\0');
  std::size_t offset = 0;
  while (offset < content.size()) {
    const ssize_t n = ::read(fd, &content[offset], content.size() - offset);
    if (n < 0 && errno == EINTR)
      continue;
    if (n <= 0) {
      ::close(fd);
      return false;
    }
    offset += static_cast<std::size_t>(n);
  }
  ::close(fd);

  bool saw_version = false, saw_type = false, saw_endpoint = false, saw_key = false;
  std::string version;
  std::istringstream stream(content);
  std::string line;
  while (std::getline(stream, line)) {
    if (!line.empty() && line.back() == '\r')
      line.pop_back();
    if (line.empty())
      continue;
    const auto eq = line.find('=');
    if (eq == std::string::npos)
      return false;
    const std::string k = line.substr(0, eq);
    const std::string v = line.substr(eq + 1);
    if (k == "version") {
      if (saw_version) return false;
      saw_version = true;
      version = v;
    } else if (k == "server_type") {
      if (saw_type) return false;
      saw_type = true;
      out.server_type = v;
    } else if (k == "endpoint") {
      if (saw_endpoint) return false;
      saw_endpoint = true;
      out.endpoint = v;
    } else if (k == "host_key") {
      if (saw_key) return false;
      saw_key = true;
      out.host_key = v;
    } else {
      return false;
    }
  }
  if (!saw_version || !saw_type || !saw_endpoint || !saw_key)
    return false;
  if (version != "1")
    return false;
  if (out.host_key.empty() || has_control_or_space(out.host_key))
    return false;
  if (out.server_type == "ankiweb") {
    if (!out.endpoint.empty())
      return false;
    return true;
  }
  if (out.server_type == "custom") {
    if (out.endpoint.empty() || has_control_or_space(out.endpoint))
      return false;
    return true;
  }
  return false;
}

bool write_auth_record(const AuthRecord &record) {
  if (record.host_key.empty() || has_control_or_space(record.host_key))
    return false;
  if (record.server_type == "ankiweb") {
    if (!record.endpoint.empty())
      return false;
  } else if (record.server_type == "custom") {
    if (record.endpoint.empty() || has_control_or_space(record.endpoint))
      return false;
  } else {
    return false;
  }

  const std::string directory = data_directory();
  if (::mkdir(directory.c_str(), 0700) != 0 && errno != EEXIST)
    return false;
  ::chmod(directory.c_str(), 0700);

  const std::string target = auth_record_path();
  const std::string temporary = target + ".tmp." + std::to_string(::getpid());
  ::unlink(temporary.c_str());

  const int fd = ::open(temporary.c_str(),
                        O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW,
                        0600);
  if (fd < 0)
    return false;
  ::fchmod(fd, 0600);

  const std::string payload =
      "version=1\nserver_type=" + record.server_type +
      "\nendpoint=" + record.endpoint +
      "\nhost_key=" + record.host_key + "\n";
  std::size_t written = 0;
  bool ok = true;
  while (written < payload.size()) {
    const ssize_t n = ::write(fd, payload.data() + written, payload.size() - written);
    if (n < 0 && errno == EINTR)
      continue;
    if (n <= 0) {
      ok = false;
      break;
    }
    written += static_cast<std::size_t>(n);
  }
  if (ok && ::fsync(fd) != 0)
    ok = false;
  if (::close(fd) != 0)
    ok = false;
  if (!ok || ::rename(temporary.c_str(), target.c_str()) != 0) {
    ::unlink(temporary.c_str());
    return false;
  }
  return fsync_directory(directory);
}

} // namespace

std::string json_string(const std::string &value) {
  std::ostringstream output;
  output << '"';
  constexpr char hex[] = "0123456789abcdef";
  for (const unsigned char character : value) {
    switch (character) {
    case '"':
      output << "\\\"";
      break;
    case '\\':
      output << "\\\\";
      break;
    case '\b':
      output << "\\b";
      break;
    case '\f':
      output << "\\f";
      break;
    case '\n':
      output << "\\n";
      break;
    case '\r':
      output << "\\r";
      break;
    case '\t':
      output << "\\t";
      break;
    default:
      if (character < 0x20)
        output << "\\u00" << hex[character >> 4U]
               << hex[character & 0x0fU];
      else
        output << static_cast<char>(character);
    }
  }
  output << '"';
  return output.str();
}

class Collection::Impl {
public:
  Impl() : backend_(ankink_anki_backend_new()) {
    // Fail closed: load only the atomic versioned auth-v1.conf record.
    // Never auto-migrate ambiguous legacy host-key files or fall back to AnkiWeb.
    AuthRecord record;
    if (backend_ && read_auth_record(record)) {
      const char *endpoint_arg =
          record.server_type == "custom" ? record.endpoint.c_str() : nullptr;
      const std::string res = take_json(ankink_anki_set_host_key_with_endpoint(
          backend_, record.host_key.c_str(), endpoint_arg));
      if (res.find(R"("type":"error")") == std::string::npos) {
        sync_server_type_ = record.server_type;
        sync_endpoint_ = take_optional_string(ankink_anki_sync_endpoint(backend_));
      } else {
        ankink_anki_string_free(ankink_anki_logout(backend_));
      }
    }
  }
  ~Impl() { ankink_anki_backend_free(backend_); }

  bool open(const std::string &path, std::string &error) {
    path_.clear();
    open_ = false;
    const std::string response = take_json(ankink_anki_open(backend_, path.c_str()));
    if (response.find(R"("type":"error")") != std::string::npos) {
      error = response;
      return false;
    }
    path_ = path;
    open_ = true;
    error.clear();
    return true;
  }

  AnkinkAnkiBackend *backend_{};
  std::string path_;
  std::string sync_server_type_{"none"};
  std::string sync_endpoint_;
  bool open_{};
};

Collection::Collection() : impl_(std::make_unique<Impl>()) {}
Collection::~Collection() = default;

bool Collection::open(const std::string &path, std::string &error) {
  return impl_->open(path, error);
}

bool Collection::is_open() const noexcept { return impl_->open_; }
bool Collection::is_authenticated() const noexcept {
  char *key = ankink_anki_host_key(impl_->backend_);
  if (!key)
    return false;
  ankink_anki_string_free(key);
  return true;
}
std::string Collection::sync_server_type() const { return impl_->sync_server_type_; }
std::string Collection::sync_endpoint() const { return impl_->sync_endpoint_; }
std::string Collection::path() const { return impl_->path_; }

std::string Collection::decks_json() const {
  return take_json(ankink_anki_decks(impl_->backend_));
}

std::string Collection::review_activity_json() const {
  return take_json(ankink_anki_review_activity(impl_->backend_));
}

std::string Collection::next_card_json(std::int64_t deck_id) {
  return take_json(ankink_anki_next_card(impl_->backend_, deck_id));
}

std::string Collection::answer_json(std::int64_t card_id,
                                    std::uint64_t review_token, int rating) {
  return take_json(
      ankink_anki_answer(impl_->backend_, card_id, review_token, rating));
}

std::string Collection::card_action_json(std::int64_t card_id,
                                         std::uint64_t review_token,
                                         const std::string &action) {
  return take_json(ankink_anki_card_action(
      impl_->backend_, card_id, review_token, action.c_str()));
}

std::string Collection::undo_json() {
  return take_json(ankink_anki_undo(impl_->backend_));
}

std::string Collection::login_json(const std::string &username,
                                   const std::string &password,
                                   const std::string &endpoint) {
  const std::string response = take_json(ankink_anki_login_with_endpoint(
      impl_->backend_, username.c_str(), password.c_str(),
      endpoint.empty() ? nullptr : endpoint.c_str()));
  if (response.find(R"("type":"error")") == std::string::npos) {
    const std::string key = take_optional_string(ankink_anki_host_key(impl_->backend_));
    const std::string canonical_endpoint =
        take_optional_string(ankink_anki_sync_endpoint(impl_->backend_));
    const std::string server_type =
        (!endpoint.empty() || !canonical_endpoint.empty()) ? "custom" : "ankiweb";
    if (key.empty() || (server_type == "custom" && canonical_endpoint.empty()) ||
        !write_auth_record({server_type, canonical_endpoint, key})) {
      ankink_anki_string_free(ankink_anki_logout(impl_->backend_));
      impl_->sync_server_type_ = "none";
      impl_->sync_endpoint_.clear();
      return R"({"type":"error","message":"Signed in, but could not securely save sync credentials. Synchronization is disabled until sign-in succeeds."})";
    }
    impl_->sync_server_type_ = server_type;
    impl_->sync_endpoint_ = canonical_endpoint;
  }
  return response;
}

std::string Collection::logout_json() {
  auto unlink_ok = [](const std::string &path) {
    return ::unlink(path.c_str()) == 0 || errno == ENOENT;
  };
  const bool removed_auth = unlink_ok(auth_record_path());
  const bool removed_legacy_key = unlink_ok(legacy_host_key_path());
  const bool removed_legacy_ep = unlink_ok(legacy_host_endpoint_path());
  const bool synced_dir = fsync_directory(data_directory());
  impl_->sync_server_type_ = "none";
  impl_->sync_endpoint_.clear();
  const std::string backend_resp = take_json(ankink_anki_logout(impl_->backend_));
  if (!removed_auth || !removed_legacy_key || !removed_legacy_ep || !synced_dir) {
    return R"({"type":"error","message":"Signed out in memory, but failed to durably remove saved sync credentials"})";
  }
  return backend_resp;
}

std::string Collection::sync_json() {
  return take_json(ankink_anki_sync(impl_->backend_));
}

std::string Collection::sync_media_json() {
  return take_json(ankink_anki_sync_media(impl_->backend_));
}

std::string Collection::full_download_json() {
  return take_json(ankink_anki_full_download(impl_->backend_));
}

} // namespace ankink
