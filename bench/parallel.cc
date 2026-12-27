#include "meter.hpp"
#include "search.h"

#include <algorithm>
#include <barrier>
#include <iostream>
#include <memory>
#include <thread>

struct Sample {
    std::size_t count = 0;
    std::size_t sink = 0;
};

int main(int argc, char **argv) {
    if (argc != 9)
        return 2;
    const int family = std::stoi(argv[1]);
    const int workers = std::stoi(argv[5]);
    const int warmup = std::stoi(argv[6]);
    const int rounds = std::stoi(argv[7]);
    const int passes = std::stoi(argv[8]);
    const auto before = memoryKiB("VmRSS:");
    const auto start = Clock::now();
    const auto addresses = readAddresses(argv[3]);

    // The constructor updates process-wide version fields. Finish every
    // constructor before queries start, then give each thread its own counters.
    std::vector<std::unique_ptr<xdb::search_t>> readers;
    for (int i = 0; i < workers; ++i)
        readers.push_back(std::make_unique<xdb::search_t>(argv[2], family, xdb::policy_content));

    std::barrier gate(workers + 1);
    std::vector<Sample> totals(workers);
    std::vector<std::thread> threads;
    for (int i = 0; i < workers; ++i) {
        threads.emplace_back([&, i] {
            auto &db = *readers[i];
            auto list = addresses;
            std::rotate(list.begin(), list.begin() + i * list.size() / workers, list.end());
            gate.arrive_and_wait();
            for (int round = -1; round < rounds; ++round) {
                gate.arrive_and_wait();
                Sample sample;
                for (int pass = 0; pass < (round < 0 ? warmup : passes); ++pass) {
                    for (const auto &ip : list) {
                        sample.sink += db.search(ip).size();
                        ++sample.count;
                    }
                }
                totals[i] = sample;
                gate.arrive_and_wait();
            }
            gate.arrive_and_wait();
            std::ofstream output(std::string(argv[4]) + "." + std::to_string(i));
            for (const auto &ip : addresses)
                output << db.search(ip) << '\n';
            output.close();
            if (!output)
                throw std::runtime_error("Failed to write worker results");
        });
    }
    gate.arrive_and_wait();
    const auto setup = std::chrono::duration_cast<std::chrono::microseconds>(Clock::now() - start);
    const auto ready = memoryKiB("VmRSS:");
    std::cout << "{\"beforeKiB\":" << before << ",\"readyKiB\":" << ready
              << ",\"setupUs\":" << setup.count() << ",\"samples\":[";
    for (int round = -1; round < rounds; ++round) {
        const auto then = Clock::now();
        gate.arrive_and_wait();
        gate.arrive_and_wait();
        const auto time = std::chrono::duration_cast<std::chrono::nanoseconds>(Clock::now() - then);
        Sample all;
        for (const auto &sample : totals) {
            all.count += sample.count;
            all.sink += sample.sink;
        }
        std::cout << (round < 0 ? "" : ",") << "{\"ns\":" << time.count()
                  << ",\"count\":" << all.count << ",\"sink\":" << all.sink << "}";
    }
    const auto peak = memoryKiB("VmHWM:");
    gate.arrive_and_wait();
    for (auto &thread : threads)
        thread.join();
    std::cout << "],\"peakKiB\":" << peak << "}\n";
}
