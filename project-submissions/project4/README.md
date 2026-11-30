# Linguaggio macchina Hack

**Project 4**

Hack è un linguaggio macchina a **16 bit**. Ha **2 tipi** di istruzioni (A e C), più le **L-instruction**, che esistono solo nell'assembly:

| Istruzione | Assembly | Binario | Cosa fa |
|---|---|---|---|
| **A-instruction** | `@value` | `0vvv vvvv vvvv vvvv` | mette `value` nel registro **A** |
| **C-instruction** | `dest=comp;jump` | `111a cccc ccdd djjj` | calcola `comp` con l'ALU, salva in `dest`, salta se `jump` |
| **L-instruction** | `(MySymbol)` | nessuno: non diventa un'istruzione | dà il nome `MySymbol` all'indirizzo ROM dell'istruzione successiva |

I registri che usano:

- **A**: registro nella CPU (usato per salvare un valore o un indirizzo);
- **D**: registro nella CPU (usato per salvare dati);
- **M**: registro nella RAM, all'indirizzo contenuto in A, cioè `RAM[A]`.

---

## A-instruction

- **Assembly**: `@value` (es. `@123`, `@MyVar`)
  - `value` è un numero oppure un simbolo (vedi **Simboli**, più sotto).
- **Binario**: `0vvv vvvv vvvv vvvv`
  - primo bit `0` → è una A-instruction;
  - 15 bit `v` → il valore, quindi da **0** a **32767**.

Questa istruzione fa mettere il valore `value` nel registro **A**.

```
@123   →   0000 0000 0111 1011
```

---

## C-instruction

- **Assembly**: `dest = comp ; jump` (es. `D=A+1;JMP`)
- **Binario**:

```
1 1 1 a c1 c2 c3 c4 c5 c6 d1 d2 d3 j1 j2 j3
      └───── comp ──────┘ └ dest ┘ └ jump ┘
```

Questa istruzione specifica **quale operazione** vogliamo far compiere all'ALU e **dove salvarne il risultato**.

- `comp` → cosa calcola l'ALU (il risultato si chiama **out**);
- `dest` → dove salvare out;
- `jump` → se saltare, in base a out.

`dest` e `jump` si possono omettere: `D=A` (nessun salto), `0;JMP` (nessuna destinazione).

### dest

Dove salvare il risultato dell'operazione `comp`. Ogni bit accende una destinazione: **d1 → A**, **d2 → D**, **d3 → M**.

| d1 | d2 | d3 | Simbolo | Destinazione |
|:-:|:-:|:-:|:-:|---|
| 0 | 0 | 0 | *(null)* | nessuna: il risultato non viene salvato |
| 0 | 0 | 1 | `M` | registro identificato dal valore in A (`RAM[A]`) |
| 0 | 1 | 0 | `D` | registro D |
| 0 | 1 | 1 | `MD` | `RAM[A]` e D |
| 1 | 0 | 0 | `A` | registro A |
| 1 | 0 | 1 | `AM` | A e `RAM[A]` |
| 1 | 1 | 0 | `AD` | A e D |
| 1 | 1 | 1 | `AMD` | A, `RAM[A]` e D |

### comp

L'operazione dell'ALU. Il bit `a` sceglie il secondo operando: **a = 0 → A**, **a = 1 → M**.

| a = 0 | a = 1 | c1 | c2 | c3 | c4 | c5 | c6 |
|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `0` | | 1 | 0 | 1 | 0 | 1 | 0 |
| `1` | | 1 | 1 | 1 | 1 | 1 | 1 |
| `-1` | | 1 | 1 | 1 | 0 | 1 | 0 |
| `D` | | 0 | 0 | 1 | 1 | 0 | 0 |
| `A` | `M` | 1 | 1 | 0 | 0 | 0 | 0 |
| `!D` | | 0 | 0 | 1 | 1 | 0 | 1 |
| `!A` | `!M` | 1 | 1 | 0 | 0 | 0 | 1 |
| `-D` | | 0 | 0 | 1 | 1 | 1 | 1 |
| `-A` | `-M` | 1 | 1 | 0 | 0 | 1 | 1 |
| `D+1` | | 0 | 1 | 1 | 1 | 1 | 1 |
| `A+1` | `M+1` | 1 | 1 | 0 | 1 | 1 | 1 |
| `D-1` | | 0 | 0 | 1 | 1 | 1 | 0 |
| `A-1` | `M-1` | 1 | 1 | 0 | 0 | 1 | 0 |
| `D+A` | `D+M` | 0 | 0 | 0 | 0 | 1 | 0 |
| `D-A` | `D-M` | 0 | 1 | 0 | 0 | 1 | 1 |
| `A-D` | `M-D` | 0 | 0 | 0 | 1 | 1 | 1 |
| `D&A` | `D&M` | 0 | 0 | 0 | 0 | 0 | 0 |
| `D\|A` | `D\|M` | 0 | 1 | 0 | 1 | 0 | 1 |

### jump

Specifichiamo una **condizione sul valore out**. Se è soddisfatta, si salta all'istruzione all'indirizzo contenuto in **A** (`ROM[A]`).
Ogni bit accende un caso: `j1` → out < 0, `j2` → out = 0, `j3` → out > 0.

| j1 (out < 0) | j2 (out = 0) | j3 (out > 0) | Simbolo | Effetto |
|:-:|:-:|:-:|:-:|---|
| 0 | 0 | 0 | *(null)* | nessun salto |
| 0 | 0 | 1 | `JGT` | salta se out > 0 |
| 0 | 1 | 0 | `JEQ` | salta se out = 0 |
| 0 | 1 | 1 | `JGE` | salta se out ≥ 0 |
| 1 | 0 | 0 | `JLT` | salta se out < 0 |
| 1 | 0 | 1 | `JNE` | salta se out ≠ 0 |
| 1 | 1 | 0 | `JLE` | salta se out ≤ 0 |
| 1 | 1 | 1 | `JMP` | salta sempre |

### Esempio

`D=A+1;JMP`

| Parte | Simbolo | Bit |
|---|:-:|---|
| prefisso | | `111` |
| comp | `A+1` | a = `0`, c = `110111` |
| dest | `D` | `010` |
| jump | `JMP` | `111` |

```
D=A+1;JMP   →   111 0 110111 010 111   =   1110 1101 1101 0111
```

---

## L-instruction

- **Assembly**: `(MySymbol)`
- **Binario**: nessuno, non diventa un'istruzione.

Dichiara un **tag** (o *label*): dà il nome `MySymbol` all'indirizzo ROM dell'istruzione successiva.
Così `@MySymbol` punta a quell'istruzione (es. per saltarci con `0;JMP`).

### Simboli

`@` + stringa è una normale **A-instruction**, con un nome al posto del numero. I simboli si dividono in:

- **Tag**: sono indirizzi di memoria **ROM**, cioè puntano alle **istruzioni**.
- **Variabili**: sono indirizzi di memoria **RAM**, cioè puntano ai **dati**.
- **Predefiniti**: hanno già un valore fisso (`SP`, `R0`…`R15`, `SCREEN`, `KBD`…, vedi la symbol table).

Come si riconoscono nell'assembly:

| | Nell'assembly c'è… |
|---|---|
| **Tag** | sia `(MySymbol)` sia `@MySymbol`, in qualsiasi ordine |
| **Variabile** | solo `@MySymbol`, e `MySymbol` non è predefinito |
| **Predefinito** | `@SCREEN`, `@R0`, …: solo `@`, ma non è una variabile |

In binario i simboli non esistono: l'**assembler** li risolve tutti attraverso **due passate** dell'assembly.

---

## Dall'assembly al binario: le due passate

### ① Prima passata: costruire la symbol table

La **symbol table** è una mappa *chiave → valore* che parte con dei valori di default:

| Simbolo | Valore | | Simbolo | Valore |
|---|--:|---|---|--:|
| `SP` | 0 | | `R0` … `R15` | 0 … 15 |
| `LCL` | 1 | | `SCREEN` | 16384 |
| `ARG` | 2 | | `KBD` | 24576 |
| `THIS` | 3 | | | |
| `THAT` | 4 | | | |

- Ispeziono riga per riga, tenendo traccia dell'indirizzo ROM dell'istruzione corrente (**contatore istruzioni ROM**, parte da 0).
- Quando incontro una **A/C-instruction** → incremento il contatore.
- Quando incontro una riga vuota o un commento `//` → la salto, il contatore **non** aumenta: conta le istruzioni, non le righe.
- Quando incontro **`(MySymbol)`** → inserisco nella symbol table `{MySymbol, contatore corrente}` (il contatore non aumenta: `(MySymbol)` non è un'istruzione).

### ② Seconda passata: tradurre

Riparte dalla riga 0.

- **C-instruction** → tradotta in binario con le tabelle `comp`, `dest`, `jump`.
- **A-instruction**:
  - **numerica** (`@123`) → tradotta in binario;
  - **simbolo** (`@MySymbol`):
    - se **∃** nella symbol table → sostituisce il simbolo con il suo valore;
    - se **∄** nella symbol table → è una nuova variabile:
      - le assegna un indirizzo RAM libero (parte da **16** e fa **+1** per ogni nuova variabile);
      - sostituisce la variabile con questo valore;
      - mette variabile e indirizzo nella symbol table (per gli eventuali utilizzi futuri).
- **L-instruction** `(MySymbol)` → skip.

---

## Esempio delle due passate

```
@x
(y)
@z
@123
@w
@y
D=0
@z
(x)
```

### ① Prima passata

| Assembly | Contatore ROM | Symbol table |
|---|:-:|---|
| `@x` | 0 | |
| `(y)` | — | `{y, 1}` |
| `@z` | 1 | |
| `@123` | 2 | |
| `@w` | 3 | |
| `@y` | 4 | |
| `D=0` | 5 | |
| `@z` | 6 | |
| `(x)` | — | `{x, 7}` |

Symbol table (senza i valori di default): `{y, 1}`, `{x, 7}`

### ② Seconda passata

| ROM | Assembly | Simboli risolti | Perché | Binario |
|:-:|---|---|---|---|
| 0 | `@x` | `@7` | tag `x` | `0000 0000 0000 0111` |
| 1 | `@z` | `@16` | nuova variabile → 16 | `0000 0000 0001 0000` |
| 2 | `@123` | `@123` | numero | `0000 0000 0111 1011` |
| 3 | `@w` | `@17` | nuova variabile → 17 | `0000 0000 0001 0001` |
| 4 | `@y` | `@1` | tag `y` | `0000 0000 0000 0001` |
| 5 | `D=0` | `D=0` | C-instruction | `1110 1010 1001 0000` |
| 6 | `@z` | `@16` | `z` è già nella symbol table | `0000 0000 0001 0000` |

`(y)` e `(x)` → skip: non diventano istruzioni.

Symbol table finale (senza i valori di default): `{y, 1}`, `{x, 7}`, `{z, 16}`, `{w, 17}`

---

## File del progetto

| File | Cosa fa |
|---|---|
| `Mult.asm` | `R2 = R0 × R1` |
| `Fill.asm` | finché un tasto è premuto annerisce lo schermo, altrimenti lo pulisce |
