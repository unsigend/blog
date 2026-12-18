---
title: "Deque Implementation"
description: "A generic double-ended queue in C built on a power-of-two ring buffer: index masking, growth with a wrapped layout, in-place flattening, and shifting the shorter side."
pubDate: 2026-12-17
category: algorithm
coverImage: cover.png
---

## Introduction

This post walks through the design and implementation of a generic double-ended queue (deque) in C, written as part of **qds**, a small data structure library. The deque stores fixed-size elements by value in a single ring buffer and supports $O(1)$ push and pop at both ends, $O(1)$ random access, and insertion or deletion at any position.

The focus is on the parts that make a ring buffer harder than a plain dynamic array: mapping logical indices to physical slots, growing a buffer whose contents wrap around its end, and making the contents contiguous again without extra memory.

**Source:** the complete implementation is [src/deque.c](https://github.com/unsigend/qds/blob/main/src/deque.c). Code excerpts in this post omit comments.

**Image credits:** All images in this blog are created using [TikZ](https://www.overleaf.com/learn/latex/TikZ_package).

## Design

### Ring Buffer

A dynamic array supports cheap operations at its back only. Pushing to its front shifts every element by one slot, which costs $O(n)$. A ring buffer removes that cost by letting the contents start anywhere in the buffer and wrap from the last slot back to slot 0.

The deque keeps four values: the buffer capacity $c$, the number of elements $n$, the physical slot of the first element $h$ (the head), and the element size in bytes. Logical index $i$, counted from the front, lives in physical slot

$$
p(i) = (h + i) \bmod c
$$

The slot after the last element, $p(n)$, is where `push_back` writes. `push_front` moves the head back by one slot and writes there. Neither operation moves existing elements.

<img src="/blogimages/algorithm/deque/ring-layout.png" alt="Physical and logical view of a wrapped deque" width="560" />

_Figure: A wrapped deque. The physical buffer holds $e_3, e_4, e_5$ before $e_0, e_1, e_2$, but the logical order starts at the head._

Storing $h$ and $n$ is preferable to storing a head and a tail index. With head and tail alone, an empty buffer and a full buffer both satisfy $\text{head} = \text{tail}$, and an extra flag or a permanently unused slot is needed to tell them apart. With $n$ stored explicitly, both states are unambiguous.

### Power-of-Two Capacity

The capacity is always $0$ or a power of two, $c = 2^k$. This turns the modulo in $p(i)$ into a single bitwise AND:

$$
x \bmod 2^k = x \mathbin{\&} (2^k - 1)
$$

Write $x = q \cdot 2^k + r$ with $0 \le r < 2^k$. The term $q \cdot 2^k$ only has bits at positions $k$ and above, so the low $k$ bits of $x$ are exactly $r$. The mask $2^k - 1$ is $k$ ones in binary, and the AND keeps precisely those bits. For $c = 8$, $h = 6$ and $i = 3$:

$$
(6 + 3) \mathbin{\&} 7 = 1001_2 \mathbin{\&} 0111_2 = 0001_2 = 1 = 9 \bmod 8
$$

The same identity makes wrap-around free in both directions. Unsigned arithmetic in C is exact modulo $2^w$, where $w$ is the width of `size_t`, and $2^k$ divides $2^w$. An overflow or underflow therefore changes $x$ by a multiple of $2^k$, which the mask removes. Moving the head back from slot 0 needs no special case:

$$
(0 - 1) \mathbin{\&} (c - 1) = c - 1
$$

A division takes tens of cycles on current hardware while an AND takes one, and the deque computes this index on every access. Doubling on growth keeps the capacity a power of two at no extra cost. The trade-off is memory: a request for $n$ slots allocates $2^{\lceil \log_2 n \rceil}$ slots, so up to half of the buffer may stay unused.

### Layout Cases

At any moment the contents occupy one of three layouts. Every operation that touches the buffer as a whole, such as growth, flattening, and sorting, has to distinguish them.

<img src="/blogimages/algorithm/deque/layout-cases.png" alt="Flat, offset, and wrapped layouts" width="620" />

_Figure: The same five elements in three layouts. Only the wrapped layout splits the contents into two pieces._

- **Flat:** $h = 0$. The contents start at slot 0 and are contiguous.
- **Offset:** $h > 0$ and $h + n \le c$. The contents are contiguous but start later in the buffer. This layout is common: pushing to the back and popping from the front moves the head forward.
- **Wrapped:** $h + n > c$. The contents form two pieces. The **head segment** $[h, c)$ holds the first $c - h$ elements, and the **tail segment** $[0, n - (c - h))$ holds the rest.

The test for wrapping is $h + n > c$. A head close to the end of the buffer does not by itself mean the contents wrap. Two small predicates name the cases:

```c
static inline int is_wrapped(const struct qds_deque *deque)
{
    return deque->head + deque->len > deque->cap;
}

static inline int is_flat(const struct qds_deque *deque)
{
    return deque->head == 0;
}
```

## Implementation

The deque follows the conventions of the rest of the library. Functions that can fail return `0` or a negative `errno` value, allocation goes through a caller-supplied allocator, and a failed call leaves the deque unchanged.

### Structure

The handle is a plain struct allocated by the caller. Element access is a macro that applies the mask from the previous section.

```c
struct qds_deque {
    void *data;
    size_t cap;
    size_t len;
    size_t elem_size;
    size_t head;
    const struct qds_allocator *allocator;
};

#define qds__deque_index(deque, idx)                                           \
    (((deque)->head + (idx)) & ((deque)->cap - 1))
#define qds_deque_at(deque, idx)                                               \
    QDS_AT((deque)->data, (qds__deque_index(deque, idx)), (deque)->elem_size)
#define qds_deque_front(deque) qds_deque_at(deque, 0)
#define qds_deque_back(deque) qds_deque_at(deque, (deque)->len - 1)
```

`qds__deque_index` maps a logical index to a physical slot, and `QDS_AT` turns a slot into a byte address. The double underscore marks the index macro as internal.

### Rounding to a Power of Two

`reserve` and `shrink_to_fit` both need the smallest power of two that is at least $n$:

$$
\operatorname{ceil2}(n) = 2^{\lceil \log_2 n \rceil}
$$

The position of the highest set bit gives $\lceil \log_2 n \rceil$ directly. For $n \ge 2$, the highest set bit of $n - 1$ is at position $w - 1 - \operatorname{clz}(n - 1)$, where $\operatorname{clz}$ counts leading zero bits, so

$$
\operatorname{ceil2}(n) = 2^{\,w - \operatorname{clz}(n - 1)}
$$

Subtracting one first keeps exact powers unchanged. For $n = 8$, $n - 1 = 0111_2$ has 61 leading zeros in 64 bits, giving $2^3 = 8$. For $n = 9$, $n - 1 = 1000_2$ has 60, giving $2^4 = 16$. `__builtin_clzll` compiles to a single instruction (`lzcnt` on x86, `clz` on ARM).

```c
static inline size_t round_up_to_pow2(size_t n)
{
    if (n <= 1)
        return 1;

    return 1ULL << (sizeof(size_t) * CHAR_BIT - __builtin_clzll(n - 1));
}
```

The guard matters: $\operatorname{clz}(0)$ is undefined, and $n = 1$ would compute it. Both $0$ and $1$ map to $1 = 2^0$, which matches C23 `stdc_bit_ceil`. Inputs above $2^{w-1}$ have no representable result and are the caller's responsibility.

### Growth

Growing a flat or offset deque is a plain `realloc`. A wrapped deque needs one more step. After `realloc` the elements keep their physical slots, but the mask changes from $2^k - 1$ to $2^{k+1} - 1$, so the tail segment no longer follows the head segment logically. One of the two segments has to move into the new space.

<img src="/blogimages/algorithm/deque/growth.png" alt="Growth of a wrapped deque" width="640" />

_Figure: Growth from 8 to 16 slots. The shorter segment moves, and the other one stays in place._

- **Head segment shorter:** copy $[h, c)$ to the end of the new buffer, $[c' - (c - h),\ c')$, and move the head there.
- **Tail segment shorter:** copy $[0, t)$ to just past the old end, $[c,\ c + t)$. The head does not change.

Moving the shorter segment bounds the fix-up at $c / 2$ element copies. The source and destination never overlap because the destination lies entirely in the newly allocated part, so `memcpy` is safe.

```c
int qds_deque_reserve(struct qds_deque *deque, size_t cap)
{
    void *buf;

    if (deque->cap >= cap)
        return 0;

    cap = round_up_to_pow2(cap);
    buf = deque->allocator->realloc(deque->allocator->ctx, deque->data,
                                    cap * deque->elem_size);
    if (buf == NULL)
        return -ENOMEM;

    if (is_wrapped(deque)) {
        size_t head_len, tail_len;

        head_len = deque->cap - deque->head;
        tail_len = deque->len - head_len;

        if (head_len < tail_len) {
            memcpy(QDS_AT(buf, cap - head_len, deque->elem_size),
                   QDS_AT(buf, deque->head, deque->elem_size),
                   head_len * deque->elem_size);

            deque->head = cap - head_len;
        } else {
            memcpy(QDS_AT(buf, deque->cap, deque->elem_size),
                   QDS_AT(buf, 0, deque->elem_size),
                   tail_len * deque->elem_size);
        }
    }

    deque->data = buf;
    deque->cap = cap;

    return 0;
}
```

All checks happen before the deque is modified, so a failed `realloc` leaves it untouched. Pushes grow through `reserve(cap + 1)`. With $c = 2^k$, rounding $2^k + 1$ up yields $2^{k+1}$, which gives geometric growth without a separate growth factor.

### Flatten

Sorting and shrinking need the contents in one contiguous run starting at slot 0. `flatten` produces that layout in place.

The offset case is a single `memmove` of $n$ elements from slot $h$ to slot 0. The ranges may overlap, so `memcpy` is not allowed here.

The wrapped case is a rotation. Split the buffer at the head into $P = [0, h)$ and $Q = [h, c)$. The buffer reads $PQ$, and the goal is $QP$. Reversing each part and then the whole buffer achieves it, since reversing a concatenation reverses the order of its parts:

$$
\left(P^{R}\, Q^{R}\right)^{R} = Q\, P
$$

<img src="/blogimages/algorithm/deque/flatten.png" alt="Flatten by three reversals" width="620" />

_Figure: Rotating left by $h$ with three reversals. Free slots travel with $P$ and end up after the elements._

Each reversal swaps whole elements of `elem_size` bytes, using the library's `qds_reverse` helper. The rotation uses no extra memory and cannot fail, so `flatten` returns `void`.

```c
static void flatten(struct qds_deque *deque)
{
    if (is_flat(deque))
        return;

    if (is_wrapped(deque)) {
        size_t head_len = deque->cap - deque->head;

        qds_reverse(deque->data, deque->cap - head_len, deque->elem_size);
        qds_reverse(QDS_AT(deque->data, deque->head, deque->elem_size),
                    head_len, deque->elem_size);
        qds_reverse(deque->data, deque->cap, deque->elem_size);
    } else {
        memmove(QDS_AT(deque->data, 0, deque->elem_size),
                QDS_AT(deque->data, deque->head, deque->elem_size),
                deque->len * deque->elem_size);
    }

    deque->head = 0;
}
```

The rotation costs $O(c)$ element swaps rather than $O(n)$, because it also moves the free slots. Both callers already do at least linear work, so this does not change their complexity.

### Shrink and Sort

`shrink_to_fit` reduces the capacity to $\operatorname{ceil2}(n)$. It computes the new capacity first and returns early when nothing would change. Otherwise it flattens, then shrinks with `realloc`. Flattening first is required: a shrinking `realloc` keeps only the first $c'$ slots, and in a wrapped or offset layout some elements live above that bound.

```c
    newcap = round_up_to_pow2(deque->len);
    if (newcap == deque->cap)
        return;

    flatten(deque);
    buf = deque->allocator->realloc(deque->allocator->ctx, deque->data,
                                    newcap * deque->elem_size);
```

The request is non-binding. If `realloc` fails the capacity stays the same, but the elements may already have been moved by `flatten`. Their order is preserved, which is all the API promises.

`sort` flattens and then calls `qsort` on the contiguous range, at a cost of $O(n \log n)$ plus the $O(c)$ rotation.

```c
void qds_deque_sort(struct qds_deque *deque,
                    int (*cmp)(const void *, const void *))
{
    if (deque->len == 0)
        return;

    flatten(deque);

    qsort(qds_deque_at(deque, 0), deque->len, deque->elem_size, cmp);
}
```

### Push and Pop

The four end operations follow directly from the index formula.

| Operation    | Slot written or read               | State change                                                      |
| ------------ | ---------------------------------- | ----------------------------------------------------------------- |
| `push_back`  | $(h + n) \mathbin{\&} (c - 1)$     | $n \leftarrow n + 1$                                              |
| `push_front` | new $h$                            | $h \leftarrow (h - 1) \mathbin{\&} (c - 1)$, $n \leftarrow n + 1$ |
| `pop_back`   | $(h + n - 1) \mathbin{\&} (c - 1)$ | $n \leftarrow n - 1$                                              |
| `pop_front`  | $h$                                | $h \leftarrow (h + 1) \mathbin{\&} (c - 1)$, $n \leftarrow n - 1$ |

Every head update goes through two helpers. Both rely on the unsigned wrap-around from the design section, so moving back from slot 0 needs no branch.

```c
static inline void head_forward(struct qds_deque *deque, size_t steps)
{
    deque->head = (deque->head + steps) & (deque->cap - 1);
}

static inline void head_backward(struct qds_deque *deque, size_t steps)
{
    deque->head = (deque->head - steps) & (deque->cap - 1);
}
```

`push_front` grows the buffer when it is full, moves the head back one slot, and writes the new front. `pop_front` copies the front out and moves the head forward. The back operations only change $n$.

```c
int qds_deque_push_front(struct qds_deque *deque, const void *data)
{
    int err;

    if (deque->len == deque->cap) {
        if ((err = qds_deque_reserve(deque, deque->cap + 1)))
            return err;
    }

    head_backward(deque, 1);
    memcpy(qds_deque_at(deque, 0), data, deque->elem_size);
    deque->len++;

    return 0;
}

int qds_deque_pop_front(struct qds_deque *deque, void *store)
{
    if (deque->len == 0)
        return -ENOENT;

    if (store)
        memcpy(store, qds_deque_at(deque, 0), deque->elem_size);

    head_forward(deque, 1);
    deque->len--;

    return 0;
}
```

Pops never allocate and report `-ENOENT` on an empty deque. All four run in $O(1)$, amortized for pushes. A source pointer into the deque's own storage is undefined behavior, as for every insertion in the library. The caller copies the element out first.

## Insertion and Deletion

### Shift the Shorter Side

Inserting at logical index $i$ needs a free slot at $i$. A dynamic array can only open it by moving the $n - i$ elements after it. A deque has a second choice: move the $i$ elements before it one slot towards the front, together with the head. Choosing the side with fewer elements bounds the cost at

$$
O\big(\min(i,\ n - i)\big)
$$

which makes operations near either end cheap. Deleting index $i$ is the mirror image, with $i$ elements in front and $n - i - 1$ behind.

<img src="/blogimages/algorithm/deque/shift.png" alt="Insert by shifting the back side or the front side" width="520" />

_Figure: Inserting $x$ at $i = 2$. Shifting the front side moves two elements instead of four._

### Shifting Across the Wrap

A logical range such as $[0, i)$ can cross the end of the buffer physically, so a single `memmove` on physical addresses is wrong in general. The deque moves one element at a time through `qds_deque_at`, and the mask handles the wrap. The cost stays $O(\min(i, n - i))$ element copies.

Two helpers move the logical range $[i, i + m)$ by `step` slots. The loop direction keeps elements from being overwritten before they move: high to low when moving right, low to high when moving left. Counting down with `i-- > idx` tests before decrementing, so the unsigned index never wraps below `idx`.

```c
static inline void shift_right(struct qds_deque *deque, size_t idx, size_t n,
                               size_t step)
{
    if (n == 0 || step == 0)
        return;

    for (size_t i = idx + n; i-- > idx;)
        memcpy(qds_deque_at(deque, i + step), qds_deque_at(deque, i),
               deque->elem_size);
}

static inline void shift_left(struct qds_deque *deque, size_t idx, size_t n,
                              size_t step)
{
    if (n == 0 || step == 0)
        return;

    for (size_t i = idx; i < idx + n; ++i)
        memcpy(qds_deque_at(deque, i - step), qds_deque_at(deque, i),
               deque->elem_size);
}
```

With both helpers, the four cases reduce to one shift and at most one head update.

| Operation | Side  | Shift                               | Head update          |
| --------- | ----- | ----------------------------------- | -------------------- |
| insert    | front | $[0, i)$ left by one                | $h \leftarrow h - 1$ |
| insert    | back  | $[i, n)$ right by one               | none                 |
| delete    | front | $[0, i)$ right by one               | $h \leftarrow h + 1$ |
| delete    | back  | $(i, n)$, that is $[i + 1, n)$, left by one | none         |

### Insert

Insertion checks the index, grows the buffer if it is full, then shifts the shorter side. On the front side the shift runs before the head moves. Logical index $-1$ wraps to the slot just before the head, so `shift_left` with the old head writes exactly where the new head expects the elements.

```c
int qds_deque_insert(struct qds_deque *deque, size_t idx, const void *data)
{
    int err;
    size_t front_len, back_len;

    if (idx > deque->len)
        return -ERANGE;

    if (deque->len == deque->cap) {
        if ((err = qds_deque_reserve(deque, deque->cap + 1)))
            return err;
    }

    front_len = idx;
    back_len = deque->len - idx;

    if (front_len < back_len) {
        shift_left(deque, 0, front_len, 1);
        head_backward(deque, 1);
    } else
        shift_right(deque, idx, back_len, 1);

    memcpy(qds_deque_at(deque, idx), data, deque->elem_size);
    deque->len++;

    return 0;
}
```

`insert_range` follows the same structure with a shift of $m$ slots instead of one and growth through `reserve(len + m)`. The $m$ destination slots can wrap as well, so the new elements are copied one at a time through `qds_deque_at`. The index check and growth both happen before any element moves, so an allocation failure leaves the deque unchanged.

### Delete

Deletion copies the element out first, then closes the gap from the shorter side.

```c
int qds_deque_del(struct qds_deque *deque, size_t idx, void *store)
{
    size_t front_len, back_len;

    if (deque->len == 0)
        return -ENOENT;
    if (idx >= deque->len)
        return -ERANGE;

    if (store)
        memcpy(store, qds_deque_at(deque, idx), deque->elem_size);

    front_len = idx;
    back_len = deque->len - idx - 1;

    if (front_len < back_len) {
        shift_right(deque, 0, front_len, 1);
        head_forward(deque, 1);
    } else
        shift_left(deque, idx + 1, back_len, 1);

    deque->len--;

    return 0;
}
```

## Complexity

| Operation                     | Time                          |
| ----------------------------- | ----------------------------- |
| `at`, `front`, `back`         | $O(1)$                        |
| `push_*`, `pop_*`             | $O(1)$, amortized for pushes  |
| `insert`, `del`               | $O(\min(i,\ n - i))$          |
| `insert_range`                | $O(m + \min(i,\ n - i))$      |
| `reserve`                     | $O(n)$ when it reallocates    |
| `shrink_to_fit`               | $O(c)$                        |
| `sort`                        | $O(n \log n + c)$             |

## References

The Rust Standard Library. `VecDeque` source, in particular `handle_capacity_increase`, `make_contiguous`, and `wrap_copy`.
https://github.com/rust-lang/rust/blob/master/library/alloc/src/collections/vec_deque/mod.rs

Linux kernel. `kfifo`, a power-of-two ring buffer with free-running indices.
https://github.com/torvalds/linux/blob/master/lib/kfifo.c

Bentley, J. (1999). _Programming Pearls, Second Edition_, Column 2: rotation by reversal. Addison-Wesley.

Warren, H. S. (2012). _Hacker's Delight, Second Edition_, Section 3-2: rounding up to a power of 2. Addison-Wesley.

cppreference. `std::deque`.
https://en.cppreference.com/w/cpp/container/deque
