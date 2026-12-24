# Asset pipeline

These programs made the files in `assets`. You do not need them to play or change the game.

| Folder | What it makes | Written in |
| --- | --- | --- |
| `sculpt` | Armour, wings, cars, jets, submarines and rockets, by signed-distance sculpting | C++, Python, Node |
| `people` | The actors, the crowd and their motion clips | Python, Node |
| `fluid` | Fire and dust sheets, from a 3D gas simulation | C++, Python |
| `shops` | Shop interiors, from a small path tracer | C++, Python |
| `trailer`, `short` | Film the game frame by frame | Node, C++, Python |

Raw material and half-finished files go in `work/`, or in the folder named by `AERIE_WORK`. The raw material is not in this repository: download the MakeHuman base mesh and targets, and the CMU motion capture files in BVH format, to rebuild the people.

The sculptor reads two files from its own folder, `body.bin` and `fields.bin`. `sculpt/bodyprep.py` makes them from the bodies built in `people`, so run those first.

Example, one car:

```bash
cd pipeline/sculpt
g++ -O3 -march=native -ffast-math -std=c++17 -pthread '-DDESIGN="car.h"' main.cpp -o sculpt_car
CAR=sedan ./sculpt_car car.raw
npm install meshoptimizer
node packcar.mjs car.raw ../../assets/cars/sedan.txt
```

Use `ride.h` with `RIDE=jet`, `RIDE=sub` or `RIDE=rocket` for the other machines.
