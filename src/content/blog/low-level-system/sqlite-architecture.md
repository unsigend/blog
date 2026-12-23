---
title: "SQLite Architecture"
description: "How SQLite turns SQL text into page reads and writes: the SQL compiler, the bytecode virtual machine, B-trees, the file format, the pager, and atomic commit."
pubDate: 2026-12-22
category: low-level-system
tags:
  [
    "SQLite architecture",
    "SQLite internals",
    "database internals",
    "B-tree",
    "pager",
    "bytecode virtual machine",
    "VDBE",
    "atomic commit",
    "rollback journal",
    "write-ahead log",
  ]
coverImage: cover.png
coverImageCredit: "Architecture of SQLite, sqlite.org (public domain)"
---

## Introduction

SQLite is a complete SQL database in a C library. It parses SQL, plans queries, stores tables and indexes in one ordinary file, and keeps that file consistent through crashes and power loss. It does this with a stack of layers, where each layer uses only the one below it.

This post is an overview of that stack. It follows a statement from SQL text down to bytes in the file, and covers what each layer does, what it asks of the layer below, and why it is built that way. The details of each layer, such as B-tree balancing or query planning, are left out.

**NOTE:** The bytecode is from SQLite 3.54.0, with some columns removed and the spacing adjusted. The page contents come from a file written by SQLite 3.55.0. Bytecode changes between releases, so other versions may print slightly different programs.

**Image credits:** The cover is the architecture diagram from the [SQLite documentation](https://sqlite.org/arch.html). All other images are created using [TikZ](https://www.overleaf.com/learn/latex/TikZ_package).

## Overview

### A Library, Not a Server

MySQL and PostgreSQL run as separate processes. A client sends SQL over a connection and the server replies with rows. SQLite has no server. It is linked into the application, runs in the calling thread, and returns when the call is done.

Two consequences shape the design. First, nothing runs in the background, so work such as crash recovery happens inside an ordinary call, when a connection next reads the database. Second, there is no central process to coordinate access. Processes that share a database coordinate through locks on the file itself.

### The Layers

<img src="/blogimages/low-level-system/sqlite-architecture/layers.png" alt="SQLite layers: interface, SQL compiler, virtual machine, B-tree, pager, OS interface" width="680" />

_Figure: The compiler turns SQL into a program. The backend runs it. Each arrow is labeled with what one layer hands to the next._

The code splits into two halves. The **SQL compiler** translates a statement into bytecode. The **backend** executes that bytecode against the file. The **interface** is the public C API that connects them to the application. SQLite's own diagram, the cover of this post, draws the virtual machine in a separate core group. The layers are the same.

Each layer in the backend gives the one above a simpler view of storage:

| Layer           | Sees the database as              | Main source files                              |
| --------------- | --------------------------------- | ---------------------------------------------- |
| SQL compiler    | tables, columns, and indexes      | `tokenize.c`, `parse.y`, `select.c`, `where.c` |
| Virtual machine | cursors over rows, and registers  | `vdbe.c`                                       |
| B-tree          | ordered trees of keys and records | `btree.c`                                      |
| Pager           | a numbered array of pages         | `pager.c`, `pcache.c`, `wal.c`                 |
| OS interface    | files of bytes                    | `os_unix.c`, `os_win.c`                        |

The boundaries are strict. The B-tree never opens a file. The pager does not know what a row is. The virtual machine knows a tree only by its root page number, and never sees the pages inside it.

### Prepare and Step

The two halves are visible in the API. `sqlite3_prepare_v2()` runs the compiler and returns a **prepared statement**, which is the compiled program. `sqlite3_step()` runs that program until it produces a row (`SQLITE_ROW`), finishes (`SQLITE_DONE`), or fails. `sqlite3_finalize()` destroys it.

A prepared statement can be reset and run again with different parameters, which skips the compiler entirely.

The rest of this post uses one small database:

```sql
CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, age INTEGER);
CREATE INDEX users_name ON users(name);
INSERT INTO users VALUES (1,'alice',30),(2,'bob',25),(3,'carol',41);
```

## SQL Compiler

### Tokenizer and Parser

The **tokenizer** splits SQL text into keywords, identifiers, literals, and operators, and drops whitespace and comments. The **parser** takes the tokens one at a time and builds a syntax tree.

<img src="/blogimages/low-level-system/sqlite-architecture/frontend.png" alt="Tokens, syntax tree, and bytecode for one SELECT statement" width="660" />

_Figure: The same statement as tokens, as a tree, and as a program. The setup instructions of the program are omitted._

The parser is generated from a grammar file, `parse.y`, by **Lemon**, a parser generator that ships with the SQLite source. The tokenizer is written by hand. The tokenizer calls the parser for each token, the reverse of the usual YACC arrangement. This keeps the parser reentrant and thread-safe.

### Code Generator

The **code generator** walks the tree and emits bytecode. It has two jobs before that.

- **Name resolution:** it matches `users`, `name`, and `age` against the schema, and reports an error for names that do not exist. The schema is itself stored in the database file, so compiling the first statement on a connection already reads from disk.
- **Query planning:** SQL says what to return, not how. The planner chooses the algorithm: whether to scan a table or use an index, and in which order to join tables. It compares plans by estimated cost, which is mostly a measure of how many rows and pages each plan touches.

`EXPLAIN QUERY PLAN` shows the choice. A condition on `age` has no index to use, so the whole table is scanned. A condition on `name` can use `users_name`:

```text
sqlite> EXPLAIN QUERY PLAN SELECT name FROM users WHERE age > 28;
QUERY PLAN
`--SCAN users

sqlite> EXPLAIN QUERY PLAN SELECT age FROM users WHERE name = 'bob';
QUERY PLAN
`--SEARCH users USING INDEX users_name (name=?)
```

All planning happens here. Once the program exists, the virtual machine runs it as written.

## Virtual Machine

### Registers and Cursors

The virtual machine, called the **VDBE** in the source, is an interpreter. A program is a flat array of instructions. Each has an opcode and up to five operands, `p1` to `p5`. The machine has three pieces of state:

- **Program counter:** the address of the next instruction.
- **Registers:** numbered cells, each holding one SQL value: NULL, integer, real, text, or blob.
- **Cursors:** numbered positions in B-trees. A cursor points at one entry and can seek to a key or move to the next entry.

Some opcodes are low-level, such as `Goto` and `Integer`. Others are whole database operations: `SeekGE` positions a cursor at the first entry not less than a key, and `Column` extracts one column from the current row.

### Reading a Program

`EXPLAIN` prints the program instead of running it. This is the program for the table scan. The operands `p4` and `p5` are left out:

```text
sqlite> EXPLAIN SELECT name FROM users WHERE age > 28;
addr  opcode       p1  p2  p3  comment
0     Init         0   9   0   Start at 9
1     OpenRead     0   2   0   root=2 iDb=0; users
2     Rewind       0   8   0
3     Column       0   2   1   r[1]= cursor 0 column 2
4     Le           2   7   1   if r[1]<=r[2] goto 7
5     Column       0   1   3   r[3]= cursor 0 column 1
6     ResultRow    3   1   0   output=r[3]
7     Next         0   3   0
8     Halt         0   0   0
9     Transaction  0   0   2
10    Integer      28  2   0   r[2]=28
11    Goto         0   1   0
```

Execution starts at 0, jumps to the setup code at 9, and comes back to 1:

1. `Transaction` starts a read transaction and checks that the schema has not changed since the program was compiled. `Integer` loads the constant 28 into register 2.
2. `OpenRead` opens cursor 0 on the B-tree whose root is page 2. `Rewind` moves it to the first row, or jumps to `Halt` if the table is empty.
3. `Column` reads `age` into register 1. `Le` skips to `Next` if `age <= 28`. The test is the inverse of the `WHERE` clause, because it decides which rows to skip.
4. `Column` reads `name` into register 3, and `ResultRow` hands it to the caller.
5. `Next` advances the cursor and jumps back to 3, or falls through to `Halt` after the last row.

<img src="/blogimages/low-level-system/sqlite-architecture/vm.png" alt="Virtual machine state while returning the first row" width="780" />

_Figure: The state of the machine when `sqlite3_step()` returns the first row. The next call continues at instruction 7._

### Why Bytecode

Many databases, including MySQL and PostgreSQL, execute a tree of objects instead: each node pulls rows from its children. The SQLite developers give these reasons for bytecode:

- **Easy to pause:** `sqlite3_step()` must return to the application after each row and continue later. In a bytecode machine the whole execution state is a program counter, registers, and cursors, so stopping is just returning. A tree walk has to unwind its call stack and rebuild it.
- **Easy to inspect:** a flat program prints as a table. When a query is wrong or slow, the listing shows which half is at fault: the compiler that produced the program or the backend that ran it.
- **Compact:** the program is usually smaller than the syntax tree, which is freed after compilation. This matters when an application caches many prepared statements.

A tree also has advantages. It is easier to change the plan while the query runs, and easier to give nodes to different threads. These matter most for large analytic queries, which are not SQLite's main target.

## B-Tree

### Why a B-Tree

The virtual machine needs to find a row by key and to walk rows in key order. Storage delivers fixed-size pages, and each page read is expensive. A binary tree over $n$ keys needs about $\log_2 n$ steps, and each step could be a separate page read.

A **B-tree** puts many keys in each node and makes each node one page. With $f$ children per page, the depth is about $\log_f n$. As a measurement, I filled `users` with one million rows. An interior page below the root had about 385 children, and every row was reached by reading 3 pages.

### Two Kinds of Tree

SQLite has one B-tree per table and one per index. They come in two forms.

<img src="/blogimages/low-level-system/sqlite-architecture/btree.png" alt="A table b-tree and an index b-tree" width="740" />

_Figure: The same four rows as a table and as an index. The trees are drawn with tiny pages to show more than one level._

- **Table b-tree:** the key is the **rowid**, a 64-bit integer. All rows are in the leaves. Interior pages hold only rowids and child page numbers, which keeps them small and the tree shallow. This form is usually called a B+-tree.
- **Index b-tree:** the key is the indexed value followed by the rowid. There is no separate data, and interior pages hold real entries too.

A lookup through an index is therefore two searches. The index gives the rowid, and the table gives the row. If the index already contains every column the query needs, SQLite skips the second search. Such an index is called a **covering index**.

`INTEGER PRIMARY KEY` makes a column an alias for the rowid. That is why a lookup by `id` needs no index: the table is already sorted by it.

### Page Layout

A B-tree page must hold variable-length entries, keep them sorted, and allow inserts in the middle. SQLite uses a **slotted page**.

<img src="/blogimages/low-level-system/sqlite-architecture/page.png" alt="Layout of a table leaf page with three cells" width="720" />

_Figure: Page 2 of the example database. Offsets are in bytes and not drawn to scale._

An entry is stored in a **cell**. Cells fill the page from the end toward the front, in any order. An array of 2-byte cell pointers after the header grows from the front, and it is sorted by key. Inserting a row writes one cell into free space and shifts only the 2-byte pointers. Finding a key is a binary search over the pointers.

The page header records the page type, the number of cells, and where the free space is.

Two situations do not fit this layout:

- **A full page:** the B-tree moves cells between neighboring pages, or splits the page and adds a key to the parent. A split can propagate up to the root. This is the only way the tree gets deeper, so all leaves stay at the same depth.
- **A large row:** the beginning of the record stays in the cell, and the rest goes into a linked list of **overflow pages**.

### Record Format

To the B-tree, a row is an array of bytes. The meaning of those bytes is the **record format**, which the virtual machine writes with `MakeRecord` and reads with `Column`.

<img src="/blogimages/low-level-system/sqlite-architecture/record.png" alt="The bytes of one row in a table leaf cell" width="600" />

_Figure: The cell for alice, at offset 4084 of page 2. Every byte is accounted for._

A record is a header followed by the values. The header lists one **serial type** per column, a number that gives both the type and the size of the value. Here `00` is NULL, `01` is a 1-byte integer, and `17` (23 in decimal) is a text of 5 bytes.

The sizes, the rowid, and the serial types are **varints**: integers that take 1 to 9 bytes depending on their value. Small numbers take one byte.

Two properties follow. The type belongs to the value and not to the column, which is why SQLite can store text in an ordinary `INTEGER` column. And a small value takes little space: `age` is 1 byte here, not 8.

## Database File

The whole database is one file, divided into pages of equal size. The size is a power of two from 512 to 65536 bytes, and 4096 by default. Pages are numbered from 1, so page $p$ starts at byte $(p - 1) \times \text{page size}$.

<img src="/blogimages/low-level-system/sqlite-architecture/file.png" alt="The example database as three pages" width="720" />

_Figure: The complete example file. The schema table on page 1 stores the root page of every other tree._

The first 100 bytes of page 1 are the **file header**. It starts with the string `SQLite format 3` and stores settings such as the page size and the text encoding. Multi-byte integers are big-endian on every machine, so a database file can be copied anywhere.

The rest of page 1 is the root of a table named `sqlite_schema`. It has one row per table, index, view, and trigger:

```text
sqlite> SELECT type, name, rootpage FROM sqlite_schema;
type   name        rootpage
table  users       2
index  users_name  3
```

Another column, `sql`, holds the original `CREATE` statement. This is how the database describes itself. The root of `sqlite_schema` is always page 1, so SQLite can always find it. It reads these statements, parses them with its own parser, and knows every table, its columns, and its root page.

Most pages are B-tree pages or overflow pages. Pages that are no longer used go on the **freelist** and are reused before the file grows. This is why deleting rows does not shrink the file. The `VACUUM` command rebuilds it without the free pages.

## Pager

The B-tree layer assumes that it can read and modify pages, and that a group of changes either happens completely or not at all. The **pager** provides both. It is the page cache, the lock manager, and the transaction manager.

### Page Cache

<img src="/blogimages/low-level-system/sqlite-architecture/pager.png" alt="The pager between the B-tree and the files" width="660" />

_Figure: The B-tree works on pages in memory. The pager decides when they are read, journaled, and written._

The interface to the B-tree is small:

- `sqlite3PagerGet()` returns a page by number, from the cache or from the file. The page stays in memory until the B-tree releases it with `sqlite3PagerUnref()`.
- `sqlite3PagerWrite()` announces that a page is about to change. The pager saves the original content first, then lets the B-tree modify the page in memory. The page is now **dirty**.
- `sqlite3PagerCommitPhaseOne()` and `sqlite3PagerCommitPhaseTwo()` make all changes permanent. `sqlite3PagerRollback()` discards them.

The second call is the key to the design. The B-tree declares its intent, and everything needed for recovery happens inside the pager. The B-tree code contains no journaling.

### Locks

With no server, connections coordinate through locks on the database file. A lock covers the whole file. There are no table or row locks. There can be many readers or one writer that is writing the file.

<img src="/blogimages/low-level-system/sqlite-architecture/locks.png" alt="Lock states from UNLOCKED to EXCLUSIVE" width="780" />

_Figure: A reader uses only the first two states. A writer moves through all of them._

A simple shared and exclusive lock would block readers for the whole write transaction. The two states in between shorten that time.

- **RESERVED:** one connection intends to write. It changes pages in its own cache, and others continue to read the unchanged file. A second writer fails with `SQLITE_BUSY`.
- **PENDING:** the writer is ready to write the file and waits for current readers to finish. New readers are refused. Without this state, a steady stream of readers could keep the writer waiting forever.

A connection that cannot get a lock receives `SQLITE_BUSY`. It retries on its own only if the application sets a busy timeout or handler.

Readers are blocked only while the writer is waiting for or holding the exclusive lock. That is usually at commit, or earlier if the cache runs out of room for dirty pages.

### Atomic Commit

A transaction may change many pages, but a disk cannot write many pages in one indivisible step. Power can fail between two writes or in the middle of one. The pager makes the group appear atomic with a **rollback journal**: a second file, named after the database with `-journal` appended, that holds the original content of every page to be changed.

<img src="/blogimages/low-level-system/sqlite-architecture/commit.png" alt="The four steps of an atomic commit and the result of a crash at each step" width="780" />

_Figure: Changing pages A and B. Shaded pages are new content. The hatched journal is not yet safely on disk._

The order is what makes it work:

1. Save the original pages to the journal and change the copies in the cache.
2. Sync the journal. `fsync()` forces it out of the operating system's cache onto the disk.
3. Take the exclusive lock, write the changed pages to the database, and sync it.
4. Delete the journal. This is the **commit point**.

The rule behind steps 2 and 3 is that the old content must be safe on disk before the only other copy is overwritten. If the database were written first, a crash could leave a half-written page and no way to restore it.

Step 4 reduces the whole transaction to one question: does the journal exist? Deleting a file appears atomic to a process, so the answer is always yes or no.

### Recovery

Recovery needs no separate tool. When a connection takes a shared lock, it checks for a journal. A valid journal that no active writer owns is a **hot journal**: a writer crashed before its commit point. The connection takes the exclusive lock, copies the original pages back, truncates the file to its original size, and deletes the journal. Then it continues with its query.

Copying the pages back can be repeated safely. If recovery itself is interrupted, the next connection starts over and reaches the same result.

### Write-Ahead Log

The rollback journal writes every changed page twice, syncs both files, and blocks readers while the database is written. SQLite has a second mode, the **write-ahead log** (WAL), enabled with `PRAGMA journal_mode=WAL`. It reverses the roles of the two files.

<img src="/blogimages/low-level-system/sqlite-architecture/wal.png" alt="Rollback journal compared with write-ahead log" width="740" />

_Figure: The journal holds old pages and the database gets the new ones. The WAL holds new pages and the database keeps the old ones._

- **Commit:** changed pages are appended to the WAL. A commit is a mark on the last page of the transaction. The database file is not touched.
- **Read:** a reader notes where the last commit ends when its transaction starts, its **end mark**. For each page, it uses the latest copy in the WAL before that mark, or the database if there is none. It sees one consistent snapshot, even while a writer appends.
- **Checkpoint:** from time to time, the pages in the WAL are copied into the database so the log can be reused. By default this happens when a commit leaves the WAL at 1000 pages or more.

| Property            | Rollback journal            | WAL                                 |
| ------------------- | --------------------------- | ----------------------------------- |
| Readers and writer  | block each other at commit  | run at the same time                |
| Writers at a time   | one                         | one                                 |
| Commit              | two files, random writes    | one file, sequential writes         |
| Reads               | database only               | WAL first, then database            |
| Network filesystems | depends on their file locks | not supported: readers share memory |

The rollback journal is the default. The WAL is usually faster and allows more concurrency.

## OS Interface

The lowest layer is the **VFS** (virtual file system). It is a table of function pointers for everything SQLite needs from the operating system: open and delete a file, read and write at an offset, sync, lock, sleep, and get the time. SQLite ships one for Unix and one for Windows.

The layer is thin, and it has two uses. Porting SQLite to a new system means writing a new VFS and nothing else. And tests can substitute a VFS that fails on purpose. That is how the SQLite project tests I/O errors and simulates a power loss in the middle of a commit.

## One Query, Top to Bottom

### A Read

The layers together, for `SELECT age FROM users WHERE name = 'bob'`. The program opens two cursors: one on the index and one on the table. It seeks `'bob'` in the index, takes the rowid from the entry it finds, and seeks that rowid in the table.

<img src="/blogimages/low-level-system/sqlite-architecture/trace.png" alt="Calls between layers for one indexed lookup" width="780" />

_Figure: The calls behind two steps. Dashed arrows are results. The schema on page 1 was already read by the compiler. In a larger database, each seek would read one page per level of the tree._

The request changes form at each layer: a name, a key, a page number, a byte offset. No layer needs to understand the form used two layers away.

### A Write

`INSERT INTO users VALUES (4,'dave',19)` takes the same path with more work in the pager:

1. **Virtual machine:** `Transaction` starts a write transaction, which takes the RESERVED lock. `MakeRecord` builds two records: one for the table and one for the index. `IdxInsert` and `Insert` store them.
2. **B-tree:** each insert finds the leaf for its key, announces the change with `sqlite3PagerWrite()`, and adds a cell.
3. **Pager:** each announced page is saved in the journal before it changes. At the end of the statement, the pager runs the commit steps above.

I checked the journal of this statement. It contains pages 3, 2, and 1, in that order: the index leaf, the table leaf, and the file header with its change counter. One small row costs three page writes to the journal, three to the database, and the syncs that order them.

This is why many inserts are much faster inside one `BEGIN` and `COMMIT`. Without them, every statement is its own transaction and pays for its own syncs.

## Summary

| Layer           | Responsibility                             | Asks the layer below for         |
| --------------- | ------------------------------------------ | -------------------------------- |
| SQL compiler    | parse, resolve names, choose a plan        | a program to be run              |
| Virtual machine | run the program, encode and decode records | seek, next, insert, delete       |
| B-tree          | keep entries sorted in a shallow tree      | page $p$, and leave to change it |
| Pager           | cache pages, lock, commit, recover         | read, write, sync, lock          |
| OS interface    | hide the operating system                  | system calls                     |

Three ideas carry most of the design. SQL is compiled to a program, which separates planning from execution. All data lives in B-trees of fixed-size pages, which keeps lookups to a few reads. And the old content is made safe before it is overwritten, which turns many writes into one atomic commit.

## References

Haldar, S. _SQLite Database System: Design and Implementation_.
https://books.google.com/books?id=OEJ1CQAAQBAJ

SQLite. _SQLite Documentation_.
https://sqlite.org/docs.html
