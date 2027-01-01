#pragma once

#include <functional>
#include <string>
#include <vector>

namespace ankink {

using OrientationCommandRunner =
    std::function<bool(const std::vector<std::string> &, std::string &)>;

// Explicit capability guard: PW3 and unknown/unverified Kindle models default
// to system-managed orientation so ALC Ink never mutates global winmgr state.
bool kindle_orientation_control_supported() noexcept;

bool apply_kindle_rotation(const std::string &mode,
                           const OrientationCommandRunner &runner,
                           std::string &error);
bool apply_kindle_rotation(const std::string &mode, std::string &error);
bool apply_kindle_rotation_if_supported(const std::string &mode,
                                        bool supported,
                                        const OrientationCommandRunner &runner,
                                        std::string &error);
bool apply_kindle_rotation_if_supported(const std::string &mode,
                                        bool supported,
                                        std::string &error);

} // namespace ankink
