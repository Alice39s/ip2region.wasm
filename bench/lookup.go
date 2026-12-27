package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"time"

	"github.com/lionsoul2014/ip2region/binding/golang/xdb"
)

func main() {
	if len(os.Args) == 7 || os.Args[7] != "--startup" {
		runtime.GOMAXPROCS(1)
	}
	version, err := xdb.VersionFromName("v" + os.Args[1])
	check(err)
	warmup := number(os.Args[5])
	rounds := number(os.Args[6])
	before := memoryKiB("VmRSS:")
	start := time.Now()
	data, err := os.ReadFile(os.Args[2])
	check(err)
	db, err := xdb.NewWithBuffer(version, data)
	check(err)
	defer db.Close()
	open := time.Since(start).Microseconds()
	loaded := memoryKiB("VmRSS:")

	addresses := readAddresses(os.Args[3])

	var sink int
	var first float64
	var warmupNs, samples []float64
	for round := -warmup - 1; round < rounds; round++ {
		start := time.Now()
		for _, address := range addresses {
			region, err := db.Search(address)
			check(err)
			sink += len(region)
		}
		cost := time.Since(start)
		ns := float64(cost.Nanoseconds()) / float64(len(addresses))
		if round < -warmup {
			first = ns
		} else if round < 0 {
			warmupNs = append(warmupNs, ns)
		} else {
			samples = append(samples, ns)
		}
	}
	peak := memoryKiB("VmHWM:")
	output, err := os.Create(os.Args[4])
	check(err)
	writer := bufio.NewWriter(output)
	for _, address := range addresses {
		region, err := db.Search(address)
		check(err)
		_, err = fmt.Fprintln(writer, region)
		check(err)
	}
	check(writer.Flush())
	check(output.Close())
	check(json.NewEncoder(os.Stdout).Encode(map[string]any{
		"beforeKiB": before, "readyKiB": loaded, "loadKiB": loaded - before,
		"firstPassNs": first,
		"openUs":      open, "warmupNs": warmupNs, "ns": samples, "peakKiB": peak, "sink": sink,
	}))
}
