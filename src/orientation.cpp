#include "ankink/orientation.hpp"

#include <cerrno>
#include <cstring>
#include <sys/wait.h>
#include <unistd.h>

namespace ankink {
namespace {

bool run_orientation_command(const std::vector<std::string> &arguments,
                             std::string &error) {
  std::vector<char *> argv;
  argv.reserve(arguments.size() + 1);
  for (const auto &argument : arguments)
    argv.push_back(const_cast<char *>(argument.c_str()));
  argv.push_back(nullptr);

  const pid_t child = ::fork();
  if (child < 0) {
    error = std::strerror(errno);
    return false;
  }
  if (child == 0) {
    ::execv(argv[0], argv.data());
    ::_exit(127);
  }

  int status = 0;
  while (::waitpid(child, &status, 0) < 0) {
    if (errno == EINTR)
      continue;
    error = std::strerror(errno);
    return false;
  }
  if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
    error = "The Kindle window manager rejected the rotation change";
    return false;
  }
  return true;
}

} // namespace

bool kindle_orientation_control_supported() noexcept {
  // Explicit allowlist policy: Kindle Paperwhite 3 (no accelerometer) and all
  // unverified Kindle models must remain system-managed to prevent corrupting
  // com.lab126.winmgr orientationLock / ScreenRotationServiceImpl state.
  return false;
}

bool apply_kindle_rotation(const std::string &mode,
                           const OrientationCommandRunner &runner,
                           std::string &error) {
  if (mode != "auto" && mode != "locked") {
    error = "Invalid rotation mode";
    return false;
  }
  return runner({"/usr/bin/lipc-set-prop", "com.lab126.winmgr",
                 "orientationLock", mode == "auto" ? "off" : "current"},
                error);
}

bool apply_kindle_rotation(const std::string &mode, std::string &error) {
  return apply_kindle_rotation(mode, run_orientation_command, error);
}

bool apply_kindle_rotation_if_supported(const std::string &mode,
                                        bool supported,
                                        const OrientationCommandRunner &runner,
                                        std::string &error) {
  if (!supported) {
    error = "Orientation control is system-managed on this Kindle model";
    return false;
  }
  return apply_kindle_rotation(mode, runner, error);
}

bool apply_kindle_rotation_if_supported(const std::string &mode,
                                        bool supported,
                                        std::string &error) {
  return apply_kindle_rotation_if_supported(mode, supported,
                                            run_orientation_command, error);
}

} // namespace ankink
