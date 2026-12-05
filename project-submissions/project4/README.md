# Assembly e linguaggio macchina Hack

**Project 4**

Un programma Hack si scrive in **assembly** (testo); l'**assembler** lo traduce in **linguaggio macchina** (istruzioni binarie da 16 bit), che la CPU esegue.

---

## Il modello del computer

```
      ROM  (il programma)              CPU                    RAM  (i dati)
   ┌──────────────────────┐     ┌──────────────────┐     ┌────────────────────┐
 0 │ 0000000000000000 @0  │     │  A               │   0 │ RAM[0]             │
 1 │ 1111110000010000 D=M │     │  D               │   1 │ RAM[1]             │
 2 │ …                    │ ──► │  PC              │ ◄─► │ …                  │
   └──────────────────────┘     └──────────────────┘     └────────────────────┘
      sola lettura
```

Nel disegno, a destra di ogni istruzione binaria è scritta l'istruzione assembly corrispondente (vedi **Le istruzioni**).

| Componente | Cos'è |
|---|---|
| **ROM** | contiene il programma: un'istruzione binaria da 16 bit per cella, dall'indirizzo 0. |
| **RAM** | contiene i dati: celle da 16 bit, con indirizzi da 0 a 24576 (vedi **La mappa della RAM**). |
| **A** | registro da 16 bit. Il suo valore si usa come dato, come indirizzo RAM o come indirizzo ROM (vedi sotto). |
| **D** | registro da 16 bit. Contiene un dato; non si usa mai come indirizzo. |
| **M** | non è un registro della CPU: è la cella di RAM all'indirizzo contenuto in A, cioè `RAM[A]`. |
| **PC** | *program counter*: contiene l'indirizzo ROM dell'istruzione da eseguire. |

I dati (in A, D e nelle celle RAM) sono interi a 16 bit in complemento a 2 (da −32768 a 32767).

### Ciclo di esecuzione

All'avvio `PC = 0`. A ogni ciclo di clock la CPU esegue `ROM[PC]`, poi PC diventa `PC + 1`,
a meno che l'istruzione salti (vedi **jump**): in quel caso PC diventa il valore di A (vedi **Come si esegue**).

### I tre usi di A

| Uso | Esempio (vedi **C-instruction**) | Con A = 100 |
|---|---|---|
| **dato** | `D=A` | D = 100 |
| **indirizzo RAM** | `D=M` | D = `RAM[100]` |
| **indirizzo ROM** (a cui saltare) | `0;JMP` | la prossima istruzione eseguita è `ROM[100]` |

Per questo, prima di una C-instruction che legge A, legge o scrive M, o salta, A deve contenere il dato o l'indirizzo richiesto: di solito lo imposta la A-instruction (vedi **A-instruction**) immediatamente precedente.

### La mappa della RAM

| Indirizzi | Cosa c'è | Simboli |
|---|---|---|
| 0 – 15 | 16 celle di uso generale | `R0` … `R15` (le prime cinque anche `SP`, `LCL`, `ARG`, `THIS`, `THAT`) |
| 16 – 16383 | celle libere per i dati del programma (da 16 in su l'assembler assegna gli indirizzi alle variabili, vedi **Simboli**) | |
| 16384 – 24575 | schermo: un bit per pixel, 1 = nero | `SCREEN` = 16384 |
| 24576 | tastiera: il codice del tasto premuto, 0 se nessuno | `KBD` = 24576 |

---

## Le istruzioni

Le istruzioni sono di due tipi:

- **A-instruction** (`@value`): carica una costante in A;
- **C-instruction** (`dest=comp;jump`): calcola un valore (`comp`); può salvarlo in uno o più tra A, D e M (`dest`) e, in base al confronto del valore con 0, saltare (`jump`).

Ogni riga contiene al massimo un'istruzione; spazi, righe vuote e commenti (da `//` a fine riga) sono ignorati. Le righe `(NOME)` dichiarano etichette (vedi **Simboli**).

---

## A-instruction: `@value`

Carica in A la costante `value`.

```
@123   →   0000 0000 0111 1011
           │└───── 123 ──────┘
           └─ 0 = A-instruction
```

- `value` è un **numero decimale** o un **simbolo** (`i`, `LOOP`, `SCREEN`; vedi **Simboli**).
- 15 bit per il valore, quindi da **0** a **32767**. I negativi non si possono scrivere in `@value`: si ottengono con una C-instruction (vedi **comp**), per esempio `D=-1` per −1, oppure `@5` e poi `D=-A` per −5.

---

## C-instruction: `dest=comp;jump`

### Come si esegue

La CPU calcola `comp`; il risultato si chiama **out**. Poi, nello stesso ciclo di clock:

- out viene scritto in `dest`;
- se la condizione `jump` è vera per out, si salta a `ROM[A]`.

M (in lettura e in scrittura) e l'indirizzo ROM a cui saltare usano sempre il valore che A aveva **prima** dell'istruzione, anche quando `dest` contiene A.

| Istruzione | Effetto |
|---|---|
| `M=M+1` | RAM[A] = RAM[A] + 1 |
| `D;JGT` | se D > 0 salta a ROM[A] |
| `D=D-1;JEQ` | D = D − 1; se il risultato è 0 salta a ROM[A] |

`dest` e `jump` sono facoltativi: senza `dest` si omette anche `=`, senza `jump` anche `;`. `comp` c'è sempre: per un salto incondizionato si scrive di solito `0;JMP`.

### Codifica binaria

```
1  1  1  a  c1 c2 c3 c4 c5 c6  d1 d2 d3  j1 j2 j3
└──┬──┘  └─────── comp ─────┘  └─dest─┘  └─jump─┘
   │
   └─ il primo 1 = C-instruction; gli altri due bit non sono usati e valgono 1
```

Il **mnemonico** è la forma testuale di un campo comp, dest o jump nell'istruzione assembly (per esempio `D+1`, `MD`, `JGT`); le tabelle seguenti danno i bit di ciascuno.

### comp: cosa calcolare

Il bit `a` indica se la comp usa A (**a = 0**) o M (**a = 1**); le comp che non usano né A né M hanno a = 0.

Operatori: `+` e `-` sono somma e sottrazione in complemento a 2 (`-D` è l'opposto di D); `!`, `&`, `|` sono NOT, AND e OR bit a bit.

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

Sono valide **solo queste 28** comp, con gli operandi in quest'ordine: `D+A` è valida, `A+D` no; `D+1` è valida, `D+2` no.

### dest: dove salvare

Un bit per destinazione: **d1 → A**, **d2 → D**, **d3 → M**. Più bit possono valere 1 insieme.

| d1 (A) | d2 (D) | d3 (M) | Mnemonico | Salva out in |
|:-:|:-:|:-:|:-:|---|
| 0 | 0 | 0 | *(nessuno)* | nessuna destinazione |
| 0 | 0 | 1 | `M` | `RAM[A]` |
| 0 | 1 | 0 | `D` | D |
| 0 | 1 | 1 | `MD` | `RAM[A]` e D |
| 1 | 0 | 0 | `A` | A |
| 1 | 0 | 1 | `AM` | A e `RAM[A]` |
| 1 | 1 | 0 | `AD` | A e D |
| 1 | 1 | 1 | `AMD` | A, `RAM[A]` e D |

### jump: quando saltare

Un bit per condizione: **j1 → out < 0**, **j2 → out = 0**, **j3 → out > 0**.
Si salta se out soddisfa almeno una delle condizioni il cui bit vale 1.

| j1 (< 0) | j2 (= 0) | j3 (> 0) | Mnemonico | Salta se |
|:-:|:-:|:-:|:-:|---|
| 0 | 0 | 0 | *(nessuno)* | mai |
| 0 | 0 | 1 | `JGT` | out > 0 |
| 0 | 1 | 0 | `JEQ` | out = 0 |
| 0 | 1 | 1 | `JGE` | out ≥ 0 |
| 1 | 0 | 0 | `JLT` | out < 0 |
| 1 | 0 | 1 | `JNE` | out ≠ 0 |
| 1 | 1 | 0 | `JLE` | out ≤ 0 |
| 1 | 1 | 1 | `JMP` | sempre |

### Esempi di traduzione

| Istruzione | `111` | a | c1…c6 | dest | jump | Binario |
|---|:-:|:-:|:-:|:-:|:-:|---|
| `D=A+1;JMP` | `111` | `0` | `110111` | `010` | `111` | `1110 1101 1101 0111` |
| `M=D+M` | `111` | `1` | `000010` | `001` | `000` | `1111 0000 1000 1000` |
| `D;JGT` | `111` | `0` | `001100` | `000` | `001` | `1110 0011 0000 0001` |

---

## Simboli

Un simbolo è un **nome che l'assembler sostituisce con un numero**: `@i` diventa per esempio `@16`, `@LOOP` per esempio `@4`.

La riga `(NOME)` dichiara un'etichetta: non è un'istruzione e non occupa celle ROM. Ogni etichetta si dichiara una sola volta.

Per `@NOME` ci sono tre casi:

| Tipo | Si riconosce perché… | Indica | Valore |
|---|---|---|---|
| **Predefinito** | `NOME` è nella colonna *Simboli* della mappa della RAM | un indirizzo RAM fisso | quello della mappa: `@SCREEN` → `@16384` |
| **Etichetta** (*label*) | nel file c'è la riga `(NOME)`, prima o dopo `@NOME` | l'indirizzo **ROM** di un'istruzione | l'indirizzo ROM dell'istruzione che segue `(NOME)` (vedi **Prima passata**) |
| **Variabile** | nessuno dei due casi precedenti | l'indirizzo **RAM** di un dato | 16, 17, 18, … (vedi **Seconda passata**) |

I nomi sono sequenze di lettere, cifre, `_`, `.`, `$`, `:` che non iniziano con una cifra; maiuscole e minuscole sono diverse. I mnemonici di comp, dest e jump (`A`, `D`, `M`, `JMP`, …) si scrivono sempre in maiuscolo.
Per convenzione le **ETICHETTE** sono in maiuscolo e le **variabili** in minuscolo.

---

## Esempio di esecuzione

Il programma calcola RAM[2] = RAM[0] + RAM[1], con RAM[0] = 3 e RAM[1] = 4. I simboli `R0`, `R1`, `R2` valgono 0, 1, 2: sono gli indirizzi delle celle, non il loro contenuto.

| PC | Istruzione | Effetto | A dopo | D dopo |
|:-:|---|---|:-:|:-:|
| 0 | `@R0` | A = 0 | 0 | – |
| 1 | `D=M` | D = RAM[0] | 0 | 3 |
| 2 | `@R1` | A = 1 | 1 | 3 |
| 3 | `D=D+M` | D = D + RAM[1] | 1 | 7 |
| 4 | `@R2` | A = 2 | 2 | 7 |
| 5 | `M=D` | RAM[2] = D = 7 | 2 | 7 |
| | `(END)` | dichiara l'etichetta `END`, che vale 6 (vedi **Fine del programma** in **Sequenze di base**) | | |
| 6 | `@END` | A = 6 | 6 | 7 |
| 7 | `0;JMP` | salta a ROM[6] | 6 | 7 |

– indica che il programma non ha ancora scritto un valore in D.

---

## Sequenze di base

Nella colonna *Operazione*, `x` indica il contenuto della cella della variabile `x`; nel codice, `@x` mette in A l'indirizzo di quella cella.

| Operazione | Codice |
|---|---|
| D = 17 (una costante) | `@17`<br>`D=A` |
| D = x (leggere una variabile) | `@x`<br>`D=M` |
| x = D (scrivere una variabile) | `@x`<br>`M=D` |
| x = 0 (per 1 e −1: `M=1`, `M=-1`) | `@x`<br>`M=0` |
| x = x + 1 | `@x`<br>`M=M+1` |
| x = y | `@y`<br>`D=M`<br>`@x`<br>`M=D` |
| salta a LOOP | `@LOOP`<br>`0;JMP` |
| se D > 0 salta a LOOP | `@LOOP`<br>`D;JGT` |
| se x = y salta a UGUALI | `@x`<br>`D=M`<br>`@y`<br>`D=D-M`<br>`@UGUALI`<br>`D;JEQ` |
| RAM[p] = 0 (p è un puntatore, vedi sotto) | `@p`<br>`A=M`<br>`M=0` |
| fine del programma | `(END)`<br>`@END`<br>`0;JMP` |

- **Puntatori** (variabili il cui valore è un indirizzo RAM, come `p`): `A=M` copia in A il valore di p, quindi l'istruzione successiva opera su `RAM[p]`.
- **Fine del programma**: Hack non ha un'istruzione di arresto. `END` vale l'indirizzo ROM dell'istruzione `@END`, quindi `0;JMP` salta a `@END` e le due istruzioni si ripetono all'infinito; senza queste due istruzioni, la CPU continua a eseguire le istruzioni contenute nelle celle ROM successive.

### Due errori da evitare

1. **Usare M e un salto nella stessa istruzione.** `D=M;JGT` è un'istruzione valida, ma usa lo stesso valore di A sia come indirizzo RAM (da leggere o scrivere) sia come indirizzo ROM a cui saltare, e di norma i due indirizzi sono diversi.
   Servono due coppie di istruzioni: `@x` e `D=M`, poi `@LOOP` e `D;JGT`.
2. **Usare due celle RAM nella stessa comp.** Non si può: una comp usa al massimo D e uno tra A e M, e M è `RAM[A]`, con un solo indirizzo in A alla volta. Si copia quindi prima la prima cella in D, poi si imposta A sull'indirizzo della seconda (vedi `se x = y salta a UGUALI` nella tabella sopra).

---

## L'assembler: dall'assembly al binario

Per tradurre `@LOOP` serve il valore di `LOOP`, ma `(LOOP)` può comparire **più avanti** nel file.
Per questo l'assembler legge il file **due volte**.

### Prima passata: trovare le etichette

L'assembler inizia con la **symbol table** (tabella *nome → numero*) che contiene solo i predefiniti, e con un **contatore ROM** (l'indirizzo ROM della prossima A- o C-instruction) a 0:

| Riga | Cosa fa l'assembler |
|---|---|
| A- o C-instruction | contatore + 1 |
| `(NOME)` | aggiunge `NOME → contatore`; il contatore **non** aumenta |

### Seconda passata: tradurre

L'assembler rilegge il file dall'inizio, con un **contatore variabili** (l'indirizzo RAM da assegnare alla prossima variabile nuova) a 16:

| Riga | Cosa fa l'assembler |
|---|---|
| `@numero` | `0` seguito dal numero in binario su 15 bit |
| `@NOME`, con `NOME` nella symbol table | lo sostituisce con il suo valore e lo traduce come `@numero` |
| `@NOME`, con `NOME` **non** nella symbol table | è una variabile (le etichette sono già tutte nella tabella): aggiunge `NOME → contatore variabili`, lo traduce con quel valore, poi contatore variabili + 1 |
| C-instruction | `111` seguito dai bit di `comp` (a, c1…c6), `dest`, `jump` |
| `(NOME)` | niente |

### Esempio

Un testo assembly costruito solo per mostrare la traduzione (non calcola nulla), che contiene tutti i casi: numero, predefinito, etichette definite prima e dopo l'uso, variabili usate una o più volte.

```
@X
(Y)
@z
@123
@w
@Y
D=0
@z
@SCREEN
(X)
0;JMP
```

**Prima passata**

| Assembly | Indirizzo ROM | Symbol table |
|---|:-:|---|
| `@X` | 0 | |
| `(Y)` | *(nessuno)* | `Y → 1` |
| `@z` | 1 | |
| `@123` | 2 | |
| `@w` | 3 | |
| `@Y` | 4 | |
| `D=0` | 5 | |
| `@z` | 6 | |
| `@SCREEN` | 7 | |
| `(X)` | *(nessuno)* | `X → 8` |
| `0;JMP` | 8 | |

**Seconda passata**

| Indirizzo ROM | Assembly | Diventa | Perché | Binario |
|:-:|---|---|---|---|
| 0 | `@X` | `@8` | etichetta, nota dalla prima passata anche se `(X)` viene dopo | `0000 0000 0000 1000` |
| 1 | `@z` | `@16` | nome nuovo: prima variabile | `0000 0000 0001 0000` |
| 2 | `@123` | `@123` | numero | `0000 0000 0111 1011` |
| 3 | `@w` | `@17` | nome nuovo: seconda variabile | `0000 0000 0001 0001` |
| 4 | `@Y` | `@1` | etichetta | `0000 0000 0000 0001` |
| 5 | `D=0` | `D=0` | C-instruction | `1110 1010 1001 0000` |
| 6 | `@z` | `@16` | già nella symbol table | `0000 0000 0001 0000` |
| 7 | `@SCREEN` | `@16384` | predefinito | `0100 0000 0000 0000` |
| 8 | `0;JMP` | `0;JMP` | C-instruction | `1110 1010 1000 0111` |

Symbol table finale (senza i predefiniti): `Y → 1`, `X → 8`, `z → 16`, `w → 17`.

---

## File del progetto

| File | Cosa fa |
|---|---|
| `Mult.asm` | RAM[2] = RAM[0] × RAM[1] |
| `Fill.asm` | finché un tasto è premuto annerisce lo schermo, altrimenti lo rende bianco |
