# Slip prediction sensitivity

Full model Brier score 0.031460. Lower is better.

40 simulated typists, 20 training runs and five future runs each. Equal typist weight.
Bars show absolute change when masking a feature at inference. Positive means worse.
This measures reliance, not causality or the effect of retraining.

| Masked input | Brier change | Magnitude |
| --- | ---: | :--- |
| sameFinger | 0.0001045 | █████████████████████ |
| repeat | 0.0000012 |  |
| sameHand | 0.0000624 | ████████████ |
| rowJump2 | 0.0000645 | █████████████ |
| rowJump1 | 0.0000445 | █████████ |
| offHome | 0.0000239 | █████ |
| pinky | 0.0000625 | ████████████ |
| ring | -0.0000119 | ██ |
| shifted | 0.0000000 |  |
| symbol | 0.0000000 |  |
| wordStart | -0.0000108 | ██ |
| afterSlip | 0.0000058 | █ |
| late | -0.0000400 | ████████ |
| early | -0.0000044 | █ |
| space | 0.0001369 | ███████████████████████████ |
