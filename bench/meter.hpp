#pragma once

#include <chrono>
#include <fstream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

using Clock = std::chrono::steady_clock;

inline long memoryKiB(const std::string &key) {
    std::ifstream status("/proc/self/status");
    std::string line;
    while (std::getline(status, line)) {
        if (line.compare(0, key.size(), key) == 0) {
            long value = 0;
            std::istringstream(line.substr(key.size())) >> value;
            if (value > 0)
                return value;
        }
    }
    throw std::runtime_error("Missing memory counter " + key);
}

inline std::vector<std::string> readAddresses(const char *path) {
    std::ifstream input(path);
    std::vector<std::string> addresses;
    std::string line;
    while (std::getline(input, line))
        addresses.push_back(line);
    if (!input.eof() || addresses.empty())
        throw std::runtime_error("Incomplete address list");
    return addresses;
}
