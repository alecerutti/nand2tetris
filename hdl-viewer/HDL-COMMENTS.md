# Comment convention for .hdl files

HDL Viewer reads the **`/** ... */` comment right before `CHIP`**.
Regular comments (`//` and `/* */`) are ignored. The file stays valid HDL:
the official nand2tetris simulator ignores these comments.

```hdl
/**
 * Multiplexor: out = a if sel == 0, b otherwise      <- free text = description
 *
 * @truth                                             <- table to check
 * | a | b | sel | out |
 * | 0 | 0 |  0  |  0  |
 * | 0 | 1 |  1  |  1  |
 */
CHIP Mux { ... }
```

## Tags

| Tag | What it is for |
|---|---|
| *(untagged text)* | Description shown under the chip name. The comments that already come with the course files work as they are. |
| `@title Text` | Optional short title. |
| `@description Text` | Explicit description, if you prefer the tag to free text. |
| `@truth` | Table for a **combinational chip**: each row is independent of the others. |
| `@sequence` | Table for a **clocked chip** (DFF, registers, RAM, PC, CPU…): rows are steps in time and a `time` column is required. |
| `@truth auto` | Documents that the full computed table is enough (see below). |

Tags start with a letter: `@12345` inside a Hack code example stays plain text.

## Tables

- The first row holds the **column names**, i.e. the names of the chip's `IN` and `OUT` pins.
  They can be in any order and you can leave some out: an omitted input is 0.
- `IN` columns are the values that get **set**, `OUT` columns are the **expected** values.
  The viewer simulates your implementation and shows mismatching cells in red,
  with the expected value under the actual one.
- A Markdown-style separator row (`|---|---|`) is allowed and ignored.

### How to write values

| Written as | Meaning |
|---|---|
| `17`, `-1` | decimal; negatives are two's complement (`-1` on 16 bits = `0xFFFF`) |
| `0x00FF`, `%X00FF` | hexadecimal |
| `0b0101`, `%B0101` | binary |
| `0101` | binary, **only** if it has exactly as many digits as the pin has bits (4 here) |
| `*` | don't care: the output is not checked (outputs only) |

The result is shown in the same format as the expected value.

### Tables over time (`@sequence`)

The `time` column follows the convention of the course `.cmp` files:

- `t+` = after the **tick** (rising edge): the DFFs have sampled their input, but the outputs have not changed yet;
- `t` = after the **tock** (falling edge): the sampled value is visible on the outputs.

The inputs of each row are set **before** the half cycle that the row represents.

```hdl
/**
 * @sequence
 * | time | in | load | out |
 * | 0+   |  1 |  1   |  0  |    <- set in=1, load=1; tick: out is still 0
 * | 1    |  1 |  1   |  1  |    <- tock: now out is 1
 * | 1+   |  0 |  0   |  1  |
 * | 2    |  0 |  0   |  1  |    <- load=0: the value is kept
 */
CHIP Bit { ... }
```

## Full computed table

For **combinational chips with at most 8 input bits** (Not, Mux, DMux8Way, Or8Way, FullAdder, …)
the viewer also computes the full table with every combination. It appears as the
"Full table (computed)" tab, even if the comment has no tags at all.
This table shows **what** your implementation does but does not check it: to get
a green check mark you need expected values written with `@truth`.

## Tree icons

| Icon | Meaning |
|---|---|
| ✓ | every row with expected values is correct |
| ✗ | at least one row does not match |
| ! | the chip has errors (syntax, unknown pins, width mismatches…) and cannot be simulated |
| ◇ | only the computed table, no expected values |
| · | no table |
