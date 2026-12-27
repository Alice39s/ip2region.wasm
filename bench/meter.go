package main

import (
	"bufio"
	"fmt"
	"os"
	"strconv"
	"strings"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}

func number(input string) int {
	n, err := strconv.Atoi(input)
	check(err)
	return n
}

func memoryKiB(key string) int {
	status, err := os.ReadFile("/proc/self/status")
	check(err)
	for _, line := range strings.Split(string(status), "\n") {
		if strings.HasPrefix(line, key) {
			var value int
			_, err := fmt.Sscanf(line, key+" %d kB", &value)
			check(err)
			if value > 0 {
				return value
			}
		}
	}
	panic("Missing memory counter " + key)
}

func readAddresses(file string) []string {
	input, err := os.Open(file)
	check(err)
	defer input.Close()
	scanner := bufio.NewScanner(input)
	var addresses []string
	for scanner.Scan() {
		addresses = append(addresses, scanner.Text())
	}
	check(scanner.Err())
	if len(addresses) == 0 {
		panic("Empty address file")
	}
	return addresses
}
