# Mechanossembly

Design a machine virtually, check the math, then build it.

Mechanossembly is a browser-based workbench for hobby electronics and mechanical projects. Pick a starter machine, change its parts and materials, and watch live checks for weight, torque, strength, balance, buoyancy, thrust and power turn green, amber or red. When the design checks out, it gives you step-by-step assembly in 3D, a parts list, a wiring table and ready-to-upload code.

## Pages

| Page | File | What it does |
| --- | --- | --- |
| Home | `index.html` | Introduction, how it works, the five machines |
| Workbench | `build.html` | Design, check and simulate a machine (`build.html#arm`, `#car`, `#boat`, `#drone`, `#humanoid`) |
| Shape Studio | `shapes.html` | Simple 3D modelling space for custom parts, with mass and STL export |
| Guide | `guide.html` | Beginner guide, glossary, safety and a searchable FAQ |

All pages share one navigation bar, one stylesheet (`css/styles.css`), a mobile menu and a saved light/dark theme.

## The five machines

| Machine | Main checks | Simulation | Code |
| --- | --- | --- | --- |
| Robotic arm | Joint torque, link strength and sag, tipping, base load, grip, power | Inverse-kinematics pick-and-place; the block falls under gravity when released | Arduino/ESP32, PCA9685 or direct pins, serial/Bluetooth/Wi-Fi/knobs |
| RC car | Hill-climbing torque, traction, driver current, voltages, chassis strength, rollover | Drives a figure-of-eight, wheels roll and steer | DC motor drivers (DRV8833, TB6612, L298N, BTS7960), Wi-Fi joystick, failsafe, obstacle braking |
| Boat | Buoyancy and freeboard, stability (metacentric height), thrust, materials in water | Floats at the computed draft, rolls more when less stable, drops its cargo and rises | ESC + rudder or twin motors, Wi-Fi joystick, failsafe |
| Drone | Thrust-to-weight, hover flight time, ESC and battery ratings, prop clearance, arm strength | Takes off, flies a loop, releases its payload (it falls), lands | Betaflight CLI or ArduPilot parameters, plus a payload-release sketch |
| Humanoid | Ankle, knee, hip, shoulder and elbow torque while walking, balance, power, channels | Walks forward, then waves | PCA9685 sketch with poses and walking/waving moves |

Every structural part can use any of 14 materials (PLA, PETG, ABS, nylon, aluminum, steel, acrylic, plywood, MDF, carbon fiber, fiberglass, HDPE, foam or a custom material). 3D-printed parts are derated for infill and layer bonding.

All numbers are estimates from simplified physics and typical part specs. Always check your real parts' datasheets and test unloaded first. Generated code hasn't been tested on your hardware.

## Features for new users

- First-visit tour of the workbench (replay with **Help tour**)
- Idea box: type "a boat that carries cargo" and a keyword matcher loads the closest machine with sensible settings
- Plain-language checks, each with a suggested fix; click a check to highlight its parts in 3D
- Assembly steps that light up their parts in 3D
- Undo/redo, autosave in the browser, save and open design files
