// A single preallocated ownership handoff, not a driver or scheduler.
// Main feeds deterministic blocks. Only consume() models the device callback.
#include <atomic>
#include <array>
#include <cstdio>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
using Block=std::array<float,256>;
static_assert(sizeof(float)==4);
static_assert(std::atomic<bool>::is_always_lock_free);
struct Handoff {
    Block samples{};
    std::atomic<bool> full{false};
    bool offer(const Block &in) noexcept {
        if(full.load(std::memory_order_acquire))return false;
        samples=in;
        full.store(true,std::memory_order_release);
        return true;
    }
    bool consume(Block &out) noexcept {
        if(!full.load(std::memory_order_acquire)){out.fill(0);return false;}
        out=samples;
        full.store(false,std::memory_order_release);
        return true;
    }
};
int main(){
#ifdef _WIN32
    _setmode(_fileno(stdin),_O_BINARY);
    _setmode(_fileno(stdout),_O_BINARY);
#endif
    Handoff slot;
    Block in{},out{};
    for(int i=0;i<16;i++){
        if(std::fread(in.data(),sizeof(float),256,stdin)!=256)return 1;
        if(!slot.offer(in)||slot.offer(in)||!slot.consume(out))return 2;
        if(std::fwrite(out.data(),sizeof(float),256,stdout)!=256)return 3;
        out.fill(1);
        if(slot.consume(out))return 4;
        for(float v:out)if(v!=0)return 5;
    }
}
