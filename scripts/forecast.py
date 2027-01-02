"""USD planning sensitivity before credits, rounded only for display."""
for label, requests, seconds, cu, storage, outbound, images, logs in [
    ('low', 10000, .10, 10, .5, .5, 1, .3),
    ('expected', 100000, .15, 60, 2, 5, 3, 3),
    ('elevated', 1000000, .25, 200, 10, 50, 10, 30),
]:
    # Assume one API request each, 60% also traverse Web, plus 20% overhead.
    active = requests * seconds * 1.2
    run = active * ((.000024 + .5 * .0000025) + .6 * (.000024 + .25 * .0000025))
    run += 1.6 * requests * .40 / 1000000
    neon = cu * .106 + storage * .35
    extras = outbound * .12 + images * .10 + logs * .50 + 4 * .06 + .03
    print(label, *(round(x, 2) for x in (run, neon, extras, run + neon + extras)))
