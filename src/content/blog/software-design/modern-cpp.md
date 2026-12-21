---
title: "Modern C++"
description: "The C++11 to C++23 features that replace C habits in systems code: ownership, views, byte handling, error values, sum types, compile-time layout, and type-safe formatting."
pubDate: 2026-12-21
category: software-design
tags:
  [
    "modern C++",
    "C++23",
    "C++20",
    "std::expected",
    "std::span",
    "std::variant",
    "std::bit_cast",
    "RAII",
    "std::print",
    "C++ best practices",
  ]
coverImage: cover.png
---

## Introduction

A lot of C++ is still written as C with classes: raw `new` and `delete`, a pointer and a length passed side by side, `memcpy` to reinterpret bytes, integer error codes, and `printf`. Each of these has a replacement in C++11 to C++23 that is safer and usually no slower.

This post covers those replacements. It is not a tour of the language. Iterators, containers, templates, and other basics are assumed. Each section names the C habit, the modern form, and the reason to switch. The examples come from the kind of code a small storage engine needs: pages of bytes, rows, a parser, and a REPL. They are the features I plan to use in [lumesql](https://github.com/unsigend/lumesql), an embedded SQL database in C++23.

**NOTE:** The examples are short and written for this post. All of them compile with Apple clang 21 and `-std=c++23 -Wall -Wextra -Wconversion -Wold-style-cast -Werror`.

**Image credits:** All images in this blog are created using [TikZ](https://www.overleaf.com/learn/latex/TikZ_package).

## Ownership

### RAII and `std::unique_ptr`

In C, every resource has a matching release call, and every exit path of a function must reach it. **RAII** (resource acquisition is initialization) ties a resource to an object: the constructor acquires it and the destructor releases it. The compiler then runs the release on every path, including early returns and exceptions.

`std::unique_ptr` is RAII for a single owner. It holds one pointer, has no runtime cost over a raw pointer with the default deleter, and releases the object when it goes out of scope. A custom deleter extends it to any C handle:

```cpp
struct FileCloser {
    void operator()(std::FILE* f) const noexcept { std::fclose(f); }
};
using File = std::unique_ptr<std::FILE, FileCloser>;

File open_file(const char* path)
{
    return File{std::fopen(path, "r+b")};
}
```

The deleter is an empty type, so `sizeof(File)` equals `sizeof(std::FILE*)`. Create owned objects with `std::make_unique<T>(args...)` instead of `new`. A raw pointer or a reference is still correct for a **non-owning** reference: it means "use this, someone else frees it".

### Move Semantics

A `std::unique_ptr` cannot be copied, because two owners would free the object twice. It can be moved. A move transfers ownership and leaves the source empty. The object itself stays where it is.

<img src="/blogimages/software-design/modern-cpp/ownership.png" alt="Moving a unique_ptr transfers ownership" width="600" />

_Figure: After the move, `b` owns the page and `a` is null. No page bytes are copied._

`std::move` does not move anything. It is a cast to an rvalue reference, which selects the move constructor or move assignment. The moved-from object is valid but unspecified. For `std::unique_ptr` it is guaranteed to be null.

### Rule of Zero

A class whose members all manage themselves needs no destructor, copy, or move operations of its own. The compiler generates the right ones from the members. This is the **rule of zero**.

```cpp
class Pager {
public:
    explicit Pager(File file) : file_{std::move(file)} {}

private:
    File file_;
    std::vector<std::unique_ptr<Page>> pages_;
};
```

`Pager` closes its file and frees its pages on destruction. It is movable and not copyable, both inferred from the members. Writing a destructor by hand would suppress the generated move operations. When a class does need a custom destructor, it needs all five special members (the rule of five). That should happen only in the few types that wrap a raw resource directly.

## Views

### `std::span`

C passes a buffer as a pointer and a length, and nothing ties the two together. `std::span<T>` (C++20) is that pair as one type. It does not own the memory. It knows its size, works with range-for, and converts implicitly from arrays, `std::array`, and `std::vector`.

```cpp
constexpr std::size_t page_size = 4096;
using Page = std::array<std::byte, page_size>;

std::span<std::byte> slot(std::span<std::byte, page_size> page,
                          std::size_t offset, std::size_t size)
{
    return page.subspan(offset, size);
}
```

A span has either a **dynamic extent**, `std::span<T>`, stored as a pointer and a size, or a **static extent**, `std::span<T, N>`, stored as a pointer only. The static form puts the size in the type. A function that takes `std::span<std::byte, 4096>` cannot be called with a buffer of the wrong size. `first<N>()` and `subspan<Offset, Count>()` produce static-extent spans from a larger one.

### `std::string_view`

`std::string_view` (C++17) is the same idea for read-only characters. A `const std::string&` parameter forces callers with a string literal or a slice of another buffer to build a temporary `std::string`. A `std::string_view` takes all of them without a copy, and `substr` on a view returns another view.

```cpp
std::string_view first_word(std::string_view line)
{
    auto end = line.find(' ');
    return line.substr(0, end);
}
```

<img src="/blogimages/software-design/modern-cpp/views.png" alt="A span and a string_view over existing memory" width="580" />

_Figure: Both views point into memory they do not own. Creating one copies a pointer and a size, and allocates nothing._

Views have two rules. A view is not null-terminated, so it cannot be passed to a C function that expects `const char*`. And a view must not outlive its owner. Returning a `std::string_view` into a local `std::string` dangles, as a raw pointer would. Views work best as function parameters and as short-lived locals. As class members or return values they need care.

## Bytes

### `std::byte`

Raw memory in C is `unsigned char` or `char`, which are also numbers and characters. `std::byte` (C++17) is a distinct type for "a byte of storage". It supports bitwise operators only, not arithmetic, and converts to an integer only through `std::to_integer<T>(b)`. Code that confuses a byte with a number no longer compiles.

### `std::bit_cast`

Reading an integer out of a byte buffer with `*reinterpret_cast<std::uint32_t*>(p)` is undefined behavior. It breaks the strict aliasing rule, and `p` may be misaligned. The C fix is `memcpy` into a local variable. `std::bit_cast<To>(from)` (C++20) is the typed form of that `memcpy`. It requires both types to be trivially copyable and of equal size, checked at compile time, and it is `constexpr`.

### `std::endian` and `std::byteswap`

A file format fixes a byte order. The CPU has its own. SQLite, for example, stores every multi-byte integer in its file as big-endian, while x86-64 and ARM64 are little-endian.

<img src="/blogimages/software-design/modern-cpp/endian.png" alt="Little-endian and big-endian byte order" width="560" />

_Figure: The same value in both byte orders. Converting between them reverses the bytes._

`std::endian::native` (C++20) states the host byte order at compile time, and `std::byteswap` (C++23) reverses the bytes of an integer, usually in one instruction (`bswap` on x86, `rev` on ARM). Together with `std::bit_cast` they replace hand-written shifts and masks:

```cpp
void store_u32_be(std::span<std::byte, 4> out, std::uint32_t value)
{
    if constexpr (std::endian::native == std::endian::little)
        value = std::byteswap(value);
    auto bytes = std::bit_cast<std::array<std::byte, 4>>(value);
    std::ranges::copy(bytes, out.begin());
}

std::uint32_t load_u32_be(std::span<const std::byte, 4> in)
{
    std::array<std::byte, 4> bytes;
    std::ranges::copy(in, bytes.begin());
    auto value = std::bit_cast<std::uint32_t>(bytes);
    if constexpr (std::endian::native == std::endian::little)
        value = std::byteswap(value);
    return value;
}
```

`if constexpr` discards the swap entirely on a big-endian host. The static-extent spans make a 3-byte or 5-byte destination a compile error. A caller writes `store_u32_be(page.subspan<0, 4>(), n)`.

## Errors

### Three Styles

C reports failure with a return code and passes the result through an out-parameter. Nothing forces the caller to check the code, and the out-parameter is in an unspecified state on failure. C++ adds two alternatives.

- **Exceptions:** `throw` transfers control to the nearest matching `catch` and destroys every object in the frames in between. The happy path has no checks, and with table-based unwinding it has almost no runtime cost. The cost is invisible control flow: any call might leave the function.
- **Error values:** the function returns either a result or an error in one object. Every caller sees the failure in the type and decides what to do with it.

<img src="/blogimages/software-design/modern-cpp/errors.png" alt="Error propagation with exceptions and with std::expected" width="620" />

_Figure: An exception skips the frames between `throw` and `catch`. An error value passes through each frame, which must forward it._

### `std::expected`

`std::expected<T, E>` (C++23) holds either a `T` or an `E`. It is the standard error value type. `std::unexpected{e}` constructs the error side.

```cpp
enum class ParseError { empty, unknown_keyword, syntax };

std::expected<Statement, ParseError> parse(std::string_view line)
{
    if (line.empty())
        return std::unexpected{ParseError::empty};
    auto word = first_word(line);
    if (word == "select")
        return Select{};
    if (word == "insert")
        return Insert{Row{1, "alice", "alice@example.com"}};
    return std::unexpected{ParseError::unknown_keyword};
}
```

`enum class` keeps the enumerators scoped (`ParseError::empty`, not `empty`) and blocks implicit conversion to `int`. `std::to_underlying` (C++23) gets the integer when it is needed. The caller tests the result like a pointer and reads the error with `error()`:

```cpp
void run(std::string_view line)
{
    auto stmt = parse(line);
    if (!stmt) {
        std::println(stderr, "error: {}", describe(stmt.error()));
        return;
    }
    execute(*stmt);
}
```

The monadic operations chain steps without writing each check by hand. `and_then` runs the next step on success and passes an error through unchanged. `transform` maps the value, and `or_else` handles the error.

```cpp
using Count = std::expected<std::size_t, ParseError>;

Count count_rows(std::string_view line)
{
    return parse(line).and_then([](const Statement& s) -> Count {
        if (std::holds_alternative<Select>(s))
            return 0uz;
        return std::unexpected{ParseError::syntax};
    });
}
```

When absence is the only failure, as in a lookup, `std::optional<T>` (C++17) is the simpler choice. A common split in systems code: `std::expected` for failures the caller is expected to handle, such as bad input, a missing file, or a full page. Exceptions, or termination, for failures it cannot handle locally, such as allocation failure or a broken invariant.

## Sum Types

### `std::variant`

A value that is one of several types is written in C as a tag plus a `union`. Nothing stops code from reading the wrong member. `std::variant<A, B>` (C++17) is a tagged union that the library keeps consistent. It stores the active index and the object, constructs and destroys the right alternative, and throws `std::bad_variant_access` on a wrong `std::get`.

```cpp
struct Insert {
    Row row;
};
struct Select {};
using Statement = std::variant<Insert, Select>;
```

### `std::visit`

`std::visit` calls a visitor with the active alternative. The `overloaded` helper merges several lambdas into one visitor, one overload per alternative:

```cpp
template <class... Fs>
struct overloaded : Fs... {
    using Fs::operator()...;
};

void execute(const Statement& stmt)
{
    std::visit(overloaded{
                   [](const Insert& s) { std::println("insert {}", s.row); },
                   [](const Select&) { std::println("select"); },
               },
               stmt);
}
```

The visit is **exhaustive**. Adding `Delete` to `Statement` turns every visitor that does not handle it into a compile error. A `switch` on a C tag only produces a warning, and only when there is no `default`.

### Variant or Virtual

A class hierarchy with virtual functions solves the same problem from the other side.

<img src="/blogimages/software-design/modern-cpp/variant.png" alt="Memory layout of std::variant and of a polymorphic object" width="620" />

_Figure: A variant stores the active alternative inline. A polymorphic object lives on the heap and dispatches through a vtable._

- **`std::variant`:** a closed set of types, fixed where the variant is declared. Adding an operation is easy: write another visitor. Adding a type touches every visitor. No allocation, and the object is a value that can be copied and compared.
- **Virtual functions:** an open set of types. Adding a type is easy: derive a new class. Adding an operation touches every class. Each object is usually heap-allocated and used through a pointer.

AST nodes, statements, and SQL values are closed sets with many operations over them, which suits `std::variant`.

## Compile Time

### `constexpr` and `static_assert`

C defines constants and layouts with `#define`. A macro has no type and no scope, and the compiler never sees its name. A `constexpr` variable is a typed constant evaluated at compile time, and a `static_assert` checks a condition at compile time. Together they describe a fixed on-disk layout and verify it in the same place:

```cpp
constexpr std::size_t id_size = sizeof(std::uint32_t);
constexpr std::size_t username_size = 32;
constexpr std::size_t email_size = 255;

constexpr std::size_t id_offset = 0;
constexpr std::size_t username_offset = id_offset + id_size;
constexpr std::size_t email_offset = username_offset + username_size;
constexpr std::size_t row_size = email_offset + email_size;
constexpr std::size_t rows_per_page = page_size / row_size;

static_assert(row_size == 291);
static_assert(rows_per_page == 14);
```

<img src="/blogimages/software-design/modern-cpp/row-layout.png" alt="Row layout and rows per page" width="580" />

_Figure: A 291-byte row and a 4096-byte page holding 14 rows. The last 22 bytes stay unused._

A change to one field size moves every offset after it. If the change breaks an assumption, the build fails instead of the database file.

### `consteval`

A `constexpr` function may run at compile time or at runtime, depending on the call. A `consteval` function (C++20) must run at compile time, and calling it with a runtime value is an error. It fits values that should never cost anything at runtime, such as a file magic number built from a string:

```cpp
consteval std::uint32_t tag(std::string_view s)
{
    std::uint32_t v = 0;
    for (char c : s)
        v = (v << 8) | static_cast<unsigned char>(c);
    return v;
}
constexpr std::uint32_t file_magic = tag("LUME");
```

`if constexpr` (C++17), used in the byte order section, completes the set. It selects a branch at compile time and discards the other. Inside a template, the discarded branch is not instantiated, so it may use operations the current type does not support.

## Formatting

### `std::format` and `std::print`

`printf` trusts the format string to match its arguments. A mismatch is undefined behavior, and the compiler catches it only as a warning for literal format strings. Streams are type-safe but verbose, and formatting state such as `std::hex` sticks to the stream.

`std::format` (C++20) and `std::print` and `std::println` (C++23) use `{}` placeholders with Python-like specifiers. The format string is checked against the argument types at compile time. `std::format("{:d}", "x")` does not compile.

```cpp
std::println("{:>4} | {:<8} |", 1, "alice");   // "   1 | alice    |"
std::println("{:#010x}", 0x0A0B0C0Du);          // "0x0a0b0c0d"
std::println(stderr, "error: {}", "empty input");
```

### Custom Formatters

A type becomes printable by specializing `std::formatter`. Inheriting from an existing formatter reuses its `parse`, so only `format` is written:

```cpp
template <>
struct std::formatter<Row> : std::formatter<std::string_view> {
    auto format(const Row& row, std::format_context& ctx) const
    {
        return std::format_to(ctx.out(), "({}, {}, {})", row.id, row.username,
                              row.email);
    }
};
```

After this, `std::println("insert {}", s.row)` in the visitor above prints `insert (1, alice, alice@example.com)`.

## Summary

| C habit                               | Modern form                               | Standard |
| ------------------------------------- | ----------------------------------------- | -------- |
| `new` / `delete`, manual cleanup      | RAII, `std::unique_ptr`, rule of zero     | C++11    |
| pointer + length                      | `std::span<T>`                            | C++20    |
| `const char*`, `const std::string&`   | `std::string_view`                        | C++17    |
| `unsigned char` as raw memory         | `std::byte`                               | C++17    |
| `memcpy` or pointer-cast type punning | `std::bit_cast`                           | C++20    |
| hand-written byte swaps               | `std::byteswap`, `std::endian`            | C++23    |
| error codes, out-parameters           | `std::expected`, `std::optional`          | C++23    |
| plain `enum`                          | `enum class`                              | C++11    |
| tag + `union`                         | `std::variant`, `std::visit`              | C++17    |
| `#define` constants                   | `constexpr`, `consteval`, `static_assert` | C++11/20 |
| `printf`, iostreams                   | `std::format`, `std::print`               | C++20/23 |

## References

CMU 15-445/645. C++ bootcamp.
https://github.com/cmu-db/15445-bootcamp

Ou, C. _Modern C++ Tutorial: C++11/14/17/20 On the Fly_.
https://changkun.de/modern-cpp/en/

cppreference. `std::span`, `std::bit_cast`, `std::byteswap`, `std::expected`, `std::variant`, `std::print`.
https://en.cppreference.com/w/cpp

Stroustrup, B. and Sutter, H. _C++ Core Guidelines_, sections R (resource management) and E (error handling).
https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines
