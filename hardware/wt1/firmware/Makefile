CFLAGS=-O2 -Wall -Wextra -Werror -Wno-unused-parameter -std=c11
LDLIBS=-lm
CORE=core/wt_core.c core/wt_store.c core/wt_adpcm.c
all: build/wt1_sim build/test_core
build/wt1_sim: $(CORE) sim/sim_main.c core/*.h
	mkdir -p build && $(CC) $(CFLAGS) -o $@ $(CORE) sim/sim_main.c
build/test_core: $(CORE) test/test_core.c core/*.h
	mkdir -p build && $(CC) $(CFLAGS) -o $@ $(CORE) test/test_core.c -lm
test: build/test_core
	./build/test_core
clean:
	rm -rf build
