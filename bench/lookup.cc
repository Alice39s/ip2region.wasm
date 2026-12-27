#include "meter.hpp"
#include "search.h"

#include <iostream>

int main(int argc, char **argv) {
    if (argc != 7)
        return 2;
    const int warmup = std::stoi(argv[5]);
    const int rounds = std::stoi(argv[6]);
    const auto before = memoryKiB("VmRSS:");
    const auto start = Clock::now();
    xdb::search_t db(argv[2], std::stoi(argv[1]), xdb::policy_content);
    const auto open = std::chrono::duration_cast<std::chrono::microseconds>(
        Clock::now() - start);
    const auto loaded = memoryKiB("VmRSS:");
    const auto addresses = readAddresses(argv[3]);

    std::size_t sink = 0;
    std::cout << "{\"openUs\":" << open.count()
              << ",\"beforeKiB\":" << before
              << ",\"readyKiB\":" << loaded
              << ",\"loadKiB\":" << loaded - before;
    for (int round = -warmup - 1; round < rounds; round++) {
        const auto then = Clock::now();
        for (const auto &ip : addresses)
            sink += db.search(ip).size();
        const auto elapsed = std::chrono::duration<double, std::nano>(
            Clock::now() - then);
        const double ns = elapsed.count() / addresses.size();
        if (round < -warmup)
            std::cout << ",\"firstPassNs\":" << ns << ",\"warmupNs\":[";
        else if (round < 0)
            std::cout << (round == -warmup ? "" : ",") << ns;
        else
            std::cout << (round ? "," : "],\"ns\":[") << ns;
    }
    const auto peak = memoryKiB("VmHWM:");
    std::ofstream output(argv[4]);
    for (const auto &ip : addresses)
        output << db.search(ip) << '\n';
    output.close();
    if (!output)
        return 4;
    std::cout << "],\"peakKiB\":" << peak << ",\"sink\":" << sink
              << "}\n";
}
