# ⚡ tsscript — Short Video Series

Animated shorts for a math/physics/coding channel, built with the **tsanim** engine. Each episode is a standalone `.txt` script in the tsanim script language, formatted for vertical (9:16) video — perfect for YouTube Shorts, TikTok, or Instagram Reels.

## Channel Branding

| File | Purpose |
|---|---|
| [intro.txt](intro.txt) | Channel intro — spinning logo + tagline |
| [outro.txt](outro.txt) | Channel outro — subscribe CTA |

Every episode includes `intro script-tsscript/intro` and `outro script-tsscript/outro` for consistent branding.

## Episodes

### 🧮 Beautiful Math (22 episodes)

| # | Title | Visual | Key Equation |
|---|---|---|---|
| 01 | [Euler's Identity](ep01-eulers-identity.txt) | Unit circle → formula reveal | e^(iπ) + 1 = 0 |
| 02 | [Golden Ratio](ep02-golden-ratio.txt) | Fibonacci squares + spiral | φ = (1+√5)/2 |
| 03 | [Fourier Transform](ep03-fourier-transform.txt) | Sine waves summing to square wave | f̂(ω) integral |
| 04 | [Pythagorean Proof](ep04-pythagorean-proof.txt) | Squares on triangle sides | a² + b² = c² |
| 05 | [The Derivative](ep05-derivative.txt) | Tangent line sliding along curve | f'(x) limit definition |
| 06 | [Integration](ep06-integration.txt) | Rectangles → smooth area | ∫ f(x)dx |
| 07 | [Vector Addition](ep07-vector-addition.txt) | Tip-to-tail arrow animation | ā + b̄ |
| 19 | [Complex Numbers](ep19-complex-numbers.txt) | Rotation on unit circle | e^(iθ) = cosθ + isinθ |
| 20 | [Taylor Series](ep20-taylor-series.txt) | Polynomial approximations stacking | sin(x) = Σ ... |
| 21 | [Bayes' Theorem](ep21-bayes-theorem.txt) | Medical test probability | P(A\|B) formula |
| 22 | [Matrix Multiplication](ep22-matrix-multiply.txt) | Row × column dot products | C_ij = Σ A_ik · B_kj |
| 25 | [Normal Distribution](ep25-normal-distribution.txt) | Bell curve + 68-95-99.7 rule | Gaussian formula |
| 27 | [Fibonacci Sequence](ep27-fibonacci.txt) | Number sequence + closed form | F_n = F_(n-1) + F_(n-2) |
| 30 | [Sine & Cosine](ep30-sine-cosine.txt) | Unit circle unrolling to waves | sin²θ + cos²θ = 1 |
| 31 | [What is π?](ep31-pi.txt) | Circle circumference trace | C = πd |
| 32 | [Logarithms](ep32-logarithms.txt) | Exponential mirror image | log rules |
| 33 | [Limits](ep33-limits.txt) | Curve approaching asymptote | lim sin(x)/x = 1 |
| 34 | [Prime Numbers](ep34-primes.txt) | Sieve of Eratosthenes array | π(n) ~ n/ln(n) |
| 35 | [Dot Product](ep35-dot-product.txt) | Projection of vectors | ā·b̄ = \|a\|\|b\|cosθ |
| 36 | [Cross Product](ep36-cross-product.txt) | Parallelogram area | ā×b̄ = \|a\|\|b\|sinθ |
| 37 | [Eigenvalues](ep37-eigenvalues.txt) | Vectors scaled not rotated | Av = λv |
| 38 | [Fractals](ep38-fractals.txt) | Koch snowflake iterations | D = log4/log3 |
| 51 | [The Number e](ep51-number-e.txt) | Exponential curve + compound interest | d/dx eˣ = eˣ |
| 56 | [Gradient Descent](ep56-gradient-descent.txt) | Ball rolling down parabola | x_{n+1} = x_n - α∇f |
| 57 | [Determinants](ep57-determinants.txt) | Square → parallelogram area scaling | det(A) = ad - bc |
| 60 | [Gaussian Integral](ep60-gaussian-integral.txt) | Bell curve area = √π | ∫e^(-x²)dx = √π |

### ⚛️ Physics (13 episodes)

| # | Title | Visual | Key Equation |
|---|---|---|---|
| 08 | [Projectile Motion](ep08-projectile-motion.txt) | Ball tracing a parabola | x = v₀cosθ·t |
| 09 | [Pendulum / SHM](ep09-pendulum.txt) | Swinging pendulum simulation | T = 2π√(L/g) |
| 10 | [Orbital Mechanics](ep10-orbital-mechanics.txt) | Planets orbiting a star | T² ∝ a³ |
| 11 | [Wave Superposition](ep11-wave-superposition.txt) | Constructive/destructive interference | A₁sin + A₂sin |
| 12 | [E = mc²](ep12-emc2.txt) | Formula reveal + energy scale | E = mc² |
| 24 | [Elastic Collisions](ep24-elastic-collisions.txt) | Balls bouncing with momentum transfer | m₁v₁ + m₂v₂ = ... |
| 28 | [Hooke's Law](ep28-hookes-law.txt) | Spring oscillation simulation | F = -kx |
| 39 | [Ohm's Law](ep39-ohms-law.txt) | V = IR formula + water analogy | V = IR |
| 40 | [Entropy](ep40-entropy.txt) | Particles spreading out | ΔS ≥ 0 |
| 41 | [Snell's Law](ep41-snells-law.txt) | Light bending at water surface | n₁sinθ₁ = n₂sinθ₂ |
| 42 | [Time Dilation](ep42-time-dilation.txt) | Lorentz factor curve | t' = t/√(1-v²/c²) |
| 43 | [Coulomb's Law](ep43-coulombs-law.txt) | Charges attracting/repelling | F = kq₁q₂/r² |
| 52 | [Doppler Effect](ep52-doppler-effect.txt) | Compressed/stretched wave fronts | f' = f(v±v_o)/(v∓v_s) |
| 53 | [Bernoulli's Principle](ep53-bernoulli.txt) | Airflow over wing → lift | P + ½ρv² = const |
| 58 | [Circular Motion](ep58-circular-motion.txt) | Object on circular path | F_c = mv²/r |

### 💻 Coding & Algorithms (19 episodes)

| # | Title | Visual | Complexity |
|---|---|---|---|
| 13 | [Binary Search](ep13-binary-search.txt) | Array with lo/mid/hi pointers | O(log n) |
| 14 | [Bubble Sort](ep14-bubble-sort.txt) | Array elements swapping | O(n²) |
| 15 | [BFS Shortest Path](ep15-bfs-shortest-path.txt) | Grid flood-fill wave | O(V + E) |
| 16 | [Recursion](ep16-recursion.txt) | Call stack push/pop | factorial(n) |
| 17 | [Big O Notation](ep17-big-o.txt) | Growth curves compared | O(1) to O(n²) |
| 18 | [DFS Tree Traversal](ep18-dfs.txt) | Tree walk animation | O(V + E) |
| 23 | [Linked List](ep23-linked-list.txt) | Nodes with pointer arrows | O(1) insert |
| 26 | [Dijkstra's Algorithm](ep26-dijkstra.txt) | Weighted graph path highlight | O((V+E) log V) |
| 29 | [Merge Sort](ep29-merge-sort.txt) | Split → sort → merge | O(n log n) |
| 44 | [Hash Tables](ep44-hash-tables.txt) | Key → bucket mapping + collision | O(1) avg |
| 45 | [Dynamic Programming](ep45-dynamic-programming.txt) | Climbing stairs DP table | O(n) vs O(2ⁿ) |
| 46 | [Quick Sort](ep46-quicksort.txt) | Pivot partition animation | O(n log n) avg |
| 47 | [Two Pointers](ep47-two-pointers.txt) | Pointers shrinking from both ends | O(n) |
| 48 | [Stacks](ep48-stacks.txt) | LIFO push/pop + valid parentheses | O(1) ops |
| 49 | [Bit Manipulation](ep49-bit-manipulation.txt) | Binary AND/OR/XOR operations | n & (n-1) |
| 50 | [Sliding Window](ep50-sliding-window.txt) | Window gliding across array | O(n) |
| 54 | [Tree Traversals](ep54-tree-traversals.txt) | Inorder/preorder/postorder walks | O(n) |
| 55 | [Heaps](ep55-heaps.txt) | Min-heap insert + extract | O(log n) |
| 59 | [Backtracking](ep59-backtracking.txt) | N-Queens board placement | O(n!) |

## How to Play

Open the tsanim playground and load any script:

```
load script-tsscript/ep01-eulers-identity
```

Or from the project's playground page at `/playground/tsanim-playground`.

## How to Record

Each script uses `format vertical` for 9:16 aspect ratio. Use the tsanim recorder to export as MP4:

```
record script-tsscript/ep01-eulers-identity
```

## Posting Schedule (20 weeks)

3 videos per week: Math Monday · Physics Wednesday · Code Friday

| Week | Mon (Math) | Wed (Physics) | Fri (Code) |
|---|---|---|---|
| 1 | Euler's Identity | Projectile Motion | Binary Search |
| 2 | Golden Ratio | Pendulum / SHM | Bubble Sort |
| 3 | Fourier Transform | Orbital Mechanics | BFS Shortest Path |
| 4 | Pythagorean Proof | Wave Superposition | Recursion |
| 5 | Derivative | E = mc² | Big O Notation |
| 6 | Integration | Elastic Collisions | DFS |
| 7 | Vector Addition | Hooke's Law | Linked List |
| 8 | Complex Numbers | Ohm's Law | Dijkstra |
| 9 | Taylor Series | Entropy | Merge Sort |
| 10 | Bayes' Theorem | Snell's Law | Hash Tables |
| 11 | Matrix Multiply | Time Dilation | Dynamic Programming |
| 12 | Normal Distribution | Coulomb's Law | Quick Sort |
| 13 | Fibonacci | Doppler Effect | Two Pointers |
| 14 | Sine & Cosine | Bernoulli's Principle | Stacks |
| 15 | What is π? | Circular Motion | Bit Manipulation |
| 16 | Logarithms | — | Sliding Window |
| 17 | Limits | — | Tree Traversals |
| 18 | Prime Numbers | — | Heaps |
| 19 | Dot / Cross Product | — | Backtracking |
| 20 | Eigenvalues / Fractals / e / Determinants / Gaussian Integral | — | Gradient Descent |

60 episodes. 20 weeks of content. 5 months of daily-feeling uploads.
