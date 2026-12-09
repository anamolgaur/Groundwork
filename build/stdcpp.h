// Groundwork's <bits/stdc++.h>.
// GCC ships this header, which includes the whole standard library; Clang's
// libc++ does not. Much DSA code starts with #include <bits/stdc++.h>, so we
// provide one that includes the commonly used headers, plus two GCC-only
// helpers (__gcd and __lg) that contest code often relies on.
#ifndef GROUNDWORK_BITS_STDCXX_H
#define GROUNDWORK_BITS_STDCXX_H
#include <algorithm>
#include <array>
#include <bitset>
#include <cassert>
#include <cctype>
#include <cfloat>
#include <chrono>
#include <climits>
#include <cmath>
#include <complex>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <functional>
#include <iomanip>
#include <iostream>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <numeric>
#include <optional>
#include <queue>
#include <random>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <string>
#include <string_view>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <variant>
#include <vector>

namespace std {
// GCC's __gcd: Euclid's algorithm. Prefer std::gcd from <numeric> in new code.
template <class T> inline T __gcd(T a, T b) {
    while (b != 0) { T t = a % b; a = b; b = t; }
    return a;
}
// GCC's __lg: floor(log2(n)) for n > 0.
inline int __lg(unsigned long long n) { return 63 - __builtin_clzll(n); }
}  // namespace std
#endif
