package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"sync"
	"time"

	"github.com/lionsoul2014/ip2region/binding/golang/xdb"
)

type sample struct {
	Count int   `json:"count"`
	Sink  int   `json:"sink"`
	NS    int64 `json:"ns"`
}

func main() {
	version, err := xdb.VersionFromName("v" + os.Args[1])
	check(err)
	workers, warmup, rounds, passes := number(os.Args[5]), number(os.Args[6]), number(os.Args[7]), number(os.Args[8])
	runtime.GOMAXPROCS(workers)
	before := memoryKiB("VmRSS:")
	start := time.Now()
	addresses := readAddresses(os.Args[3])
	data, err := os.ReadFile(os.Args[2])
	check(err)
	var ready, done sync.WaitGroup
	ready.Add(workers)
	done.Add(workers)
	samples := make(chan sample, workers)
	// Each goroutine consumes exactly one command from its own channel per round.
	commands := make([]chan int, workers)
	for i := range commands {
		commands[i] = make(chan int, 1)
		go func(i int, jobs <-chan int) {
			defer done.Done()
			// Each searcher mutates its own counters over shared read-only data.
			db, err := xdb.NewWithBuffer(version, data)
			check(err)
			defer db.Close()
			shift := i * len(addresses) / workers
			list := make([]string, 0, len(addresses))
			list = append(list, addresses[shift:]...)
			list = append(list, addresses[:shift]...)
			ready.Done()
			for n := range jobs {
				var s sample
				for pass := 0; pass < n; pass++ {
					for _, address := range list {
						region, err := db.Search(address)
						check(err)
						s.Sink += len(region)
						s.Count++
					}
				}
				samples <- s
			}
			file, err := os.Create(fmt.Sprintf("%s.%d", os.Args[4], i))
			check(err)
			writer := bufio.NewWriter(file)
			for _, address := range addresses {
				region, err := db.Search(address)
				check(err)
				_, err = fmt.Fprintln(writer, region)
				check(err)
			}
			check(writer.Flush())
			check(file.Close())
		}(i, commands[i])
	}
	ready.Wait()
	setup := time.Since(start).Microseconds()
	loaded := memoryKiB("VmRSS:")
	series := make([]sample, 0, rounds+1)
	for round := -1; round < rounds; round++ {
		n := passes
		if round < 0 {
			n = warmup
		}
		var all sample
		start := time.Now()
		for _, command := range commands {
			command <- n
		}
		for range commands {
			s := <-samples
			all.Count += s.Count
			all.Sink += s.Sink
		}
		all.NS = time.Since(start).Nanoseconds()
		series = append(series, all)
	}
	peak := memoryKiB("VmHWM:")
	for _, command := range commands {
		close(command)
	}
	done.Wait()
	check(json.NewEncoder(os.Stdout).Encode(map[string]any{
		"beforeKiB": before, "readyKiB": loaded, "setupUs": setup, "peakKiB": peak, "samples": series,
	}))
}
