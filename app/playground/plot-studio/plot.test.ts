// Plays every Plot Studio mission with real matplotlib 3.5.2 (Pyodide, the same build the browser uses) and the SAME harness text:
// the starter must fail without an error, the solution must pass on the visible and the hidden data, a copy of the solution with
// the visible data typed in must fail on the hidden data, and plausible wrong answers must be turned away. Correct answers written
// another way (pyplot vs object-oriented, colour names vs hex, ...) must pass. The figure comparison is mutation-checked.
// The first run downloads numpy and matplotlib from the Pyodide CDN (about 37 MB), pandas adds 24 MB. Run with: npm run test:plot
import { loadPyodide, type PyodideInterface } from "pyodide";
import { HARNESS, type RunResult } from "./harness";
import { DATA_INFO } from "./data";
import { CALLS, CMAPS, FORMAT, STYLES } from "./cheatsheet";
import { RANKS, WORLDS, missions, rankFor, worldStart } from "./missions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- wrong answers: [mission id, why it is wrong, code] ----------
const WRONG: [string, string, string][] = [
    ["first-line", "the wrong list (rain)", "plt.plot(days, rain)"],
    ["first-line", "x and y swapped", "plt.plot(temps, days)"],
    ["first-line", "only one list, so x is 0, 1, 2 ...", "plt.plot(temps)"],
    ["first-line", "an extra line", "plt.plot(days, temps)\nplt.plot(days, rain)"],
    ["first-line", "numbers typed in", "plt.plot([1, 2, 3, 4, 5, 6, 7], [14, 15, 16, 17, 18, 19, 20])"],
    ["labels-title", "x and y labels swapped", "plt.plot(days, temps)\nplt.title('Temperature this week')\nplt.xlabel('Temperature (C)')\nplt.ylabel('Day')"],
    ["labels-title", "no y label", "plt.plot(days, temps)\nplt.title('Temperature this week')\nplt.xlabel('Day')"],
    ["labels-title", "the title in lower case", "plt.plot(days, temps)\nplt.title('temperature this week')\nplt.xlabel('Day')\nplt.ylabel('Temperature (C)')"],
    ["oo-style", "pyplot style", "plt.plot(days, rain)\nplt.title('Rain this week')\nplt.xlabel('Day')\nplt.ylabel('Rain (mm)')"],
    ["oo-style", "subplots, but then plt.plot", "fig, ax = plt.subplots()\nplt.plot(days, rain)\nplt.title('Rain this week')\nplt.xlabel('Day')\nplt.ylabel('Rain (mm)')"],
    ["oo-style", "labels on the wrong axes", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_title('Rain this week')\nax.set_xlabel('Rain (mm)')\nax.set_ylabel('Day')"],
    ["save-show", "never saved", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_title('Rain this week')\nplt.show()"],
    ["save-show", "a different file name", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_title('Rain this week')\nfig.savefig('picture.png')"],
    ["line-style", "red instead of green", "fig, ax = plt.subplots()\nax.plot(days, temps, color='red', linestyle='--', linewidth=3, marker='o')"],
    ["line-style", "dotted instead of dashed", "fig, ax = plt.subplots()\nax.plot(days, temps, color='green', linestyle=':', linewidth=3, marker='o')"],
    ["line-style", "no markers", "fig, ax = plt.subplots()\nax.plot(days, temps, color='green', linestyle='--', linewidth=3)"],
    ["line-style", "too thin", "fig, ax = plt.subplots()\nax.plot(days, temps, color='green', linestyle='--', linewidth=2, marker='o')"],
    ["line-style", "square markers", "fig, ax = plt.subplots()\nax.plot(days, temps, color='green', linestyle='--', linewidth=3, marker='s')"],
    ["format-string", "dashed instead of dotted", "fig, ax = plt.subplots()\nax.plot(days, rain, 'r--^')"],
    ["format-string", "blue instead of red", "fig, ax = plt.subplots()\nax.plot(days, rain, 'b:^')"],
    ["format-string", "keywords, not one format string", "fig, ax = plt.subplots()\nax.plot(days, rain, color='red', linestyle=':', marker='^')"],
    ["style-sheet", "the wrong style sheet", "plt.style.use('dark_background')\nfig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_title('Temperature this week')"],
    ["style-sheet", "style chosen after the figure exists", "fig, ax = plt.subplots()\nplt.style.use('ggplot')\nax.plot(days, temps)\nax.set_title('Temperature this week')"],
    ["two-lines", "labels swapped", "fig, ax = plt.subplots()\nax.plot(months, sales, label='Costs')\nax.plot(months, costs, label='Sales')\nax.legend()"],
    ["two-lines", "labels but no legend call", "fig, ax = plt.subplots()\nax.plot(months, sales, label='Sales')\nax.plot(months, costs, label='Costs')"],
    ["two-lines", "only one line", "fig, ax = plt.subplots()\nax.plot(months, sales, label='Sales')\nax.legend()"],
    ["three-devices", "dashes the wrong way round", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, linestyle=':', label='Tablets')\nax.plot(years, laptops, linestyle='--', label='Laptops')\nax.legend()"],
    ["three-devices", "all solid", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, label='Laptops')\nax.legend()"],
    ["legend-place", "the wrong corner", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, label='Laptops')\nax.legend(loc='upper right', title='Device', ncol=3)"],
    ["legend-place", "one column", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, label='Laptops')\nax.legend(loc='upper left', title='Device')"],
    ["legend-place", "no legend title", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, label='Laptops')\nax.legend(loc='upper left', ncol=3)"],
    ["bar", "barh instead of bar", "fig, ax = plt.subplots()\nax.barh(months, sales, color='teal')\nax.set_title('Sales per month')\nax.set_ylabel('Items sold')"],
    ["bar", "the wrong colour", "fig, ax = plt.subplots()\nax.bar(months, sales, color='navy')\nax.set_title('Sales per month')\nax.set_ylabel('Items sold')"],
    ["bar", "costs instead of sales", "fig, ax = plt.subplots()\nax.bar(months, costs, color='teal')\nax.set_title('Sales per month')\nax.set_ylabel('Items sold')"],
    ["bar", "the unit label on the x axis", "fig, ax = plt.subplots()\nax.bar(months, sales, color='teal')\nax.set_title('Sales per month')\nax.set_xlabel('Items sold')"],
    ["barh", "bar instead of barh", "fig, ax = plt.subplots()\nax.bar(fruits, fruit_counts, color='orange')\nax.set_title('Fruit stall')\nax.set_xlabel('Number of fruit')"],
    ["barh", "the amount label on the y axis", "fig, ax = plt.subplots()\nax.barh(fruits, fruit_counts, color='orange')\nax.set_title('Fruit stall')\nax.set_ylabel('Number of fruit')"],
    ["stacked", "layers in the wrong order", "fig, ax = plt.subplots()\nax.bar(months, sales, label='Sales')\nax.bar(months, costs, bottom=sales, label='Costs')\nax.legend()"],
    ["stacked", "no bottom=, so the bars overlap", "fig, ax = plt.subplots()\nax.bar(months, costs, label='Costs')\nax.bar(months, sales, label='Sales')\nax.legend()"],
    ["stacked", "no legend", "fig, ax = plt.subplots()\nax.bar(months, costs, label='Costs')\nax.bar(months, sales, bottom=costs, label='Sales')"],
    ["hist", "the default 10 bins", "fig, ax = plt.subplots()\nax.hist(scores)\nax.set_xlabel('Mark')\nax.set_ylabel('Pupils')"],
    ["hist", "the wrong data", "fig, ax = plt.subplots()\nax.hist(height, bins=12)\nax.set_xlabel('Mark')\nax.set_ylabel('Pupils')"],
    ["scatter", "x and y swapped", "fig, ax = plt.subplots()\nsc = ax.scatter(weight, height, s=age * 8, c=age, cmap='plasma')\nfig.colorbar(sc, ax=ax, label='Age (years)')\nax.set_xlabel('Height (cm)')\nax.set_ylabel('Weight (kg)')"],
    ["scatter", "no colour bar", "fig, ax = plt.subplots()\nax.scatter(height, weight, s=age * 8, c=age, cmap='plasma')\nax.set_xlabel('Height (cm)')\nax.set_ylabel('Weight (kg)')"],
    ["scatter", "all dots the same size", "fig, ax = plt.subplots()\nsc = ax.scatter(height, weight, c=age, cmap='plasma')\nfig.colorbar(sc, ax=ax, label='Age (years)')\nax.set_xlabel('Height (cm)')\nax.set_ylabel('Weight (kg)')"],
    ["scatter", "the default colour map", "fig, ax = plt.subplots()\nsc = ax.scatter(height, weight, s=age * 8, c=age)\nfig.colorbar(sc, ax=ax, label='Age (years)')\nax.set_xlabel('Height (cm)')\nax.set_ylabel('Weight (kg)')"],
    ["pie", "one decimal in the percentages", "fig, ax = plt.subplots()\nax.pie(pet_counts, labels=pets, autopct='%1.1f%%', startangle=90)\nax.set_title('Pets in the class')"],
    ["pie", "no startangle", "fig, ax = plt.subplots()\nax.pie(pet_counts, labels=pets, autopct='%1.0f%%')\nax.set_title('Pets in the class')"],
    ["pie", "a bar chart instead", "fig, ax = plt.subplots()\nax.bar(pets, pet_counts)\nax.set_title('Pets in the class')"],
    ["boxplot", "no class names", "fig, ax = plt.subplots()\nax.boxplot(marks)\nax.set_ylabel('Marks')"],
    ["boxplot", "only two classes", "fig, ax = plt.subplots()\nax.boxplot(marks[:2], labels=class_names[:2])\nax.set_ylabel('Marks')"],
    ["fill-between", "the fill is too solid", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.fill_between(days, temps, alpha=0.8)"],
    ["fill-between", "no fill", "fig, ax = plt.subplots()\nax.plot(days, temps)"],
    ["errorbar", "the error is the value itself", "fig, ax = plt.subplots()\nax.errorbar(trials, mean_time, yerr=mean_time, fmt='o-', capsize=4)"],
    ["errorbar", "no end caps", "fig, ax = plt.subplots()\nax.errorbar(trials, mean_time, yerr=spread, fmt='o-')"],
    ["errorbar", "a dashed line", "fig, ax = plt.subplots()\nax.errorbar(trials, mean_time, yerr=spread, fmt='o--', capsize=4)"],
    ["step", "where='pre'", "fig, ax = plt.subplots()\nax.step(hours, battery, where='pre')\nax.set_title('Battery')"],
    ["step", "a plain line", "fig, ax = plt.subplots()\nax.plot(hours, battery)\nax.set_title('Battery')"],
    ["grid-axes", "plt.subplot (no s) one after the other", "plt.figure(figsize=(9, 4))\nplt.subplot(1, 2, 1)\nplt.plot(days, temps)\nplt.title('Temperature')\nplt.subplot(1, 2, 2)\nplt.bar(days, rain)\nplt.title('Rain')"],
    ["grid-axes", "2 rows and 1 column", "fig, (left, right) = plt.subplots(2, 1, figsize=(9, 4))\nleft.plot(days, temps)\nleft.set_title('Temperature')\nright.bar(days, rain)\nright.set_title('Rain')"],
    ["grid-axes", "the titles swapped", "fig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(days, temps)\nleft.set_title('Rain')\nright.bar(days, rain)\nright.set_title('Temperature')"],
    ["grid-axes", "the default figure size", "fig, (left, right) = plt.subplots(1, 2)\nleft.plot(days, temps)\nleft.set_title('Temperature')\nright.bar(days, rain)\nright.set_title('Rain')"],
    ["grid-axes", "one axes for both", "fig, ax = plt.subplots(figsize=(9, 4))\nax.plot(days, temps)\nax.bar(days, rain)\nax.set_title('Temperature')"],
    ["grid-axes", "rain as a line", "fig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(days, temps)\nleft.set_title('Temperature')\nright.plot(days, rain)\nright.set_title('Rain')"],
    ["share-axes", "x not shared", "fig, (top, bottom) = plt.subplots(2, 1, figsize=(6, 6))\ntop.plot(days, temps)\nbottom.plot(days, rain)\nbottom.set_xlabel('Day')"],
    ["share-axes", "the default figure size", "fig, (top, bottom) = plt.subplots(2, 1, sharex=True)\ntop.plot(days, temps)\nbottom.plot(days, rain)\nbottom.set_xlabel('Day')"],
    ["share-axes", "side by side instead of stacked", "fig, (top, bottom) = plt.subplots(1, 2, sharex=True, figsize=(6, 6))\ntop.plot(days, temps)\nbottom.plot(days, rain)\nbottom.set_xlabel('Day')"],
    ["dashboard", "no figure title", "fig, axs = plt.subplots(2, 2, figsize=(8, 6), layout='constrained')\naxs[0, 0].plot(days, temps)\naxs[0, 0].set_title('Temperature')\naxs[0, 1].bar(days, rain)\naxs[0, 1].set_title('Rain')\naxs[1, 0].hist(scores, bins=12)\naxs[1, 0].set_title('Marks')\naxs[1, 1].scatter(height, weight)\naxs[1, 1].set_title('Pupils')"],
    ["dashboard", "no constrained layout", "fig, axs = plt.subplots(2, 2, figsize=(8, 6))\naxs[0, 0].plot(days, temps)\naxs[0, 0].set_title('Temperature')\naxs[0, 1].bar(days, rain)\naxs[0, 1].set_title('Rain')\naxs[1, 0].hist(scores, bins=12)\naxs[1, 0].set_title('Marks')\naxs[1, 1].scatter(height, weight)\naxs[1, 1].set_title('Pupils')\nfig.suptitle('Studio dashboard')"],
    ["dashboard", "the plots in the wrong cells", "fig, axs = plt.subplots(2, 2, figsize=(8, 6), layout='constrained')\naxs[0, 0].plot(days, temps)\naxs[0, 0].set_title('Temperature')\naxs[0, 1].bar(days, rain)\naxs[0, 1].set_title('Rain')\naxs[1, 1].hist(scores, bins=12)\naxs[1, 1].set_title('Marks')\naxs[1, 0].scatter(height, weight)\naxs[1, 0].set_title('Pupils')\nfig.suptitle('Studio dashboard')"],
    ["mosaic", "a different layout, AB over CC", "fig, axd = plt.subplot_mosaic('AB;CC')\naxd['A'].plot(days, temps)\naxd['B'].bar(days, rain)\naxd['C'].scatter(height, weight)"],
    ["mosaic", "the wide plot is a bar chart", "fig, axd = plt.subplot_mosaic('AA;BC')\naxd['A'].bar(days, temps)\naxd['B'].bar(days, rain)\naxd['C'].scatter(height, weight)"],
    ["limits", "only the x limits", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xlim(0, 8)"],
    ["limits", "y up to 25", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xlim(0, 8)\nax.set_ylim(0, 25)"],
    ["limits", "the x axis flipped", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xlim(8, 0)\nax.set_ylim(0, 30)"],
    ["log-scale", "the log scale is on the left plot", "x = np.arange(1, 9)\ny = 3.0 ** x\nfig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(x, y)\nleft.set_yscale('log')\nleft.set_title('Linear')\nright.plot(x, y)\nright.set_title('Log')"],
    ["log-scale", "log on both plots", "x = np.arange(1, 9)\ny = 3.0 ** x\nfig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(x, y)\nleft.set_yscale('log')\nleft.set_title('Linear')\nright.plot(x, y)\nright.set_yscale('log')\nright.set_title('Log')"],
    ["log-scale", "the x axis instead of y", "x = np.arange(1, 9)\ny = 3.0 ** x\nfig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(x, y)\nleft.set_title('Linear')\nright.plot(x, y)\nright.set_xscale('log')\nright.set_title('Log')"],
    ["ticks", "labels not turned", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xticks(days)\nax.set_xticklabels(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])\nax.set_yticks([10, 15, 20, 25, 30])"],
    ["ticks", "Sunday first", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xticks(days)\nax.set_xticklabels(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])\nax.tick_params(axis='x', rotation=45)\nax.set_yticks([10, 15, 20, 25, 30])"],
    ["ticks", "y ticks every 10", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xticks(days)\nax.set_xticklabels(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])\nax.tick_params(axis='x', rotation=45)\nax.set_yticks([10, 20, 30])"],
    ["dates", "no formatter", "import matplotlib.dates as mdates\nfig, ax = plt.subplots()\nax.plot(dates, price)\nfig.autofmt_xdate()"],
    ["dates", "the wrong format", "import matplotlib.dates as mdates\nfig, ax = plt.subplots()\nax.plot(dates, price)\nax.xaxis.set_major_formatter(mdates.DateFormatter('%Y-%m-%d'))\nfig.autofmt_xdate()"],
    ["dates", "labels not turned", "import matplotlib.dates as mdates\nfig, ax = plt.subplots()\nax.plot(dates, price)\nax.xaxis.set_major_formatter(mdates.DateFormatter('%d %b'))"],
    ["twinx", "both lines on one axis", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.plot(days, rain)\nax.set_ylabel('Temperature (C)')\nax.set_ylabel('Rain (mm)')"],
    ["twinx", "labels on the wrong sides", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_ylabel('Rain (mm)')\nax2 = ax.twinx()\nax2.plot(days, rain)\nax2.set_ylabel('Temperature (C)')"],
    ["twinx", "the series swapped between the axes", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_ylabel('Temperature (C)')\nax2 = ax.twinx()\nax2.plot(days, temps)\nax2.set_ylabel('Rain (mm)')"],
    ["annotate", "no arrow", "fig, ax = plt.subplots()\nax.plot(days, temps)\nbest = temps.index(max(temps))\nax.annotate('Hottest day', xy=(days[best], temps[best]), xytext=(days[best] - 1.5, temps[best] + 1))"],
    ["annotate", "other words", "fig, ax = plt.subplots()\nax.plot(days, temps)\nbest = temps.index(max(temps))\nax.annotate('Hot day', xy=(days[best], temps[best]), xytext=(days[best] - 1.5, temps[best] + 1), arrowprops=dict(arrowstyle='->'))"],
    ["annotate", "points at the coldest day", "fig, ax = plt.subplots()\nax.plot(days, temps)\nbest = temps.index(min(temps))\nax.annotate('Hottest day', xy=(days[best], temps[best]), xytext=(days[best] - 1.5, temps[best] + 1), arrowprops=dict(arrowstyle='->'))"],
    ["ref-lines", "a solid average line", "fig, ax = plt.subplots()\nax.plot(days, temps)\navg = sum(temps) / len(temps)\nax.axhline(avg, color='gray', label='Average')\nax.axvspan(5.5, 7.5, color='gold', alpha=0.3)\nax.legend()"],
    ["ref-lines", "no shaded weekend", "fig, ax = plt.subplots()\nax.plot(days, temps)\navg = sum(temps) / len(temps)\nax.axhline(avg, color='gray', linestyle='--', label='Average')\nax.legend()"],
    ["ref-lines", "the average of the rain", "fig, ax = plt.subplots()\nax.plot(days, temps)\navg = sum(rain) / len(rain)\nax.axhline(avg, color='gray', linestyle='--', label='Average')\nax.axvspan(5.5, 7.5, color='gold', alpha=0.3)\nax.legend()"],
    ["ref-lines", "a vertical line instead", "fig, ax = plt.subplots()\nax.plot(days, temps)\navg = sum(temps) / len(temps)\nax.axvline(avg, color='gray', linestyle='--', label='Average')\nax.axvspan(5.5, 7.5, color='gold', alpha=0.3)\nax.legend()"],
    ["imshow", "the default colour map", "fig, ax = plt.subplots()\nax.imshow(heat)\nax.set_title('Heat map')"],
    ["imshow", "the table turned around", "fig, ax = plt.subplots()\nax.imshow(heat.T, cmap='hot')\nax.set_title('Heat map')"],
    ["colorbar", "no colour bar", "fig, ax = plt.subplots()\nim = ax.imshow(heat, cmap='plasma')"],
    ["colorbar", "another label", "fig, ax = plt.subplots()\nim = ax.imshow(heat, cmap='plasma')\nfig.colorbar(im, ax=ax, label='Scores')"],
    ["contour", "4 levels", "fig, ax = plt.subplots()\ncs = ax.contourf(xs, ys, Z, levels=4, cmap='viridis')\nfig.colorbar(cs, ax=ax)"],
    ["contour", "only lines, not filled", "fig, ax = plt.subplots()\ncs = ax.contour(xs, ys, Z, levels=8, cmap='viridis')\nfig.colorbar(cs, ax=ax)"],
    ["df-plot", "the wrong columns", "ax = df.plot(x='year', y=['phones', 'laptops'])\nax.set_title('Devices')\nax.set_ylabel('Items sold')"],
    ["df-plot", "no y label", "ax = df.plot(x='year', y=['phones', 'tablets'])\nax.set_title('Devices')"],
    ["df-bar", "not stacked", "fig, ax = plt.subplots()\ndf.plot(x='year', kind='bar', ax=ax)\nax.set_ylabel('Items sold')"],
    ["df-bar", "horizontal bars", "fig, ax = plt.subplots()\ndf.plot(x='year', kind='barh', stacked=True, ax=ax)\nax.set_ylabel('Items sold')"],
];

// ---------- correct answers written another way: [mission id, what is different, code] ----------
const ALSO_RIGHT: [string, string, string][] = [
    ["first-line", "object-oriented style", "fig, ax = plt.subplots()\nax.plot(days, temps)"],
    ["first-line", "NumPy arrays", "plt.plot(np.array(days), np.array(temps))"],
    ["labels-title", "ax.set(...) in one call", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set(title='Temperature this week', xlabel='Day', ylabel='Temperature (C)')"],
    ["oo-style", "ax.set(...) and a different figure size", "fig, ax = plt.subplots(figsize=(8, 3))\nax.plot(days, rain)\nax.set(title='Rain this week', xlabel='Day', ylabel='Rain (mm)')"],
    ["save-show", "savefig as a method of plt", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_title('Rain this week')\nplt.savefig('chart.png', dpi=80)\nplt.show()"],
    ["line-style", "short names and a hex colour", "fig, ax = plt.subplots()\nax.plot(days, temps, c='#008000', ls='--', lw=3, marker='o')"],
    ["line-style", "a format string plus a width", "fig, ax = plt.subplots()\nax.plot(days, temps, 'g--o', linewidth=3)"],
    ["format-string", "the letters in another order", "fig, ax = plt.subplots()\nax.plot(days, rain, ':r^')"],
    ["style-sheet", "a style context", "with plt.style.context('ggplot'):\n    fig, ax = plt.subplots()\n    ax.plot(days, temps)\n    ax.set_title('Temperature this week')"],
    ["two-lines", "the legend labels given to legend()", "fig, ax = plt.subplots()\nax.plot(months, sales)\nax.plot(months, costs)\nax.legend(['Sales', 'Costs'])"],
    ["legend-place", "loc as a number", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, label='Laptops')\nax.legend(loc=2, title='Device', ncol=3)"],
    ["bar", "pyplot style and a hex colour", "plt.bar(months, sales, color='#008080')\nplt.title('Sales per month')\nplt.ylabel('Items sold')"],
    ["hist", "pyplot style", "plt.hist(scores, bins=12)\nplt.xlabel('Mark')\nplt.ylabel('Pupils')"],
    ["stacked", "pyplot style", "plt.bar(months, costs, label='Costs')\nplt.bar(months, sales, bottom=costs, label='Sales')\nplt.legend()"],
    ["scatter", "pyplot style", "sc = plt.scatter(height, weight, s=age * 8, c=age, cmap='plasma')\nplt.colorbar(sc, label='Age (years)')\nplt.xlabel('Height (cm)')\nplt.ylabel('Weight (kg)')"],
    ["pie", "pyplot style", "plt.pie(pet_counts, labels=pets, autopct='%1.0f%%', startangle=90)\nplt.title('Pets in the class')"],
    ["grid-axes", "an array of axes", "fig, axs = plt.subplots(1, 2, figsize=(9, 4))\naxs[0].plot(days, temps)\naxs[0].set_title('Temperature')\naxs[1].bar(days, rain)\naxs[1].set_title('Rain')"],
    ["share-axes", "an array of axes", "fig, axs = plt.subplots(2, 1, sharex=True, figsize=(6, 6))\naxs[0].plot(days, temps)\naxs[1].plot(days, rain)\naxs[1].set_xlabel('Day')"],
    ["dashboard", "constrained_layout=True", "fig, axs = plt.subplots(2, 2, figsize=(8, 6), constrained_layout=True)\naxs[0, 0].plot(days, temps)\naxs[0, 0].set_title('Temperature')\naxs[0, 1].bar(days, rain)\naxs[0, 1].set_title('Rain')\naxs[1, 0].hist(scores, bins=12)\naxs[1, 0].set_title('Marks')\naxs[1, 1].scatter(height, weight)\naxs[1, 1].set_title('Pupils')\nfig.suptitle('Studio dashboard')"],
    ["limits", "ax.set(xlim=..., ylim=...)", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set(xlim=(0, 8), ylim=(0, 30))"],
    ["limits", "pyplot style", "plt.plot(days, temps)\nplt.xlim(0, 8)\nplt.ylim(0, 30)"],
    ["ticks", "pyplot style", "plt.plot(days, temps)\nplt.xticks(days, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], rotation=45)\nplt.yticks([10, 15, 20, 25, 30])"],
    ["annotate", "np.argmax and a coloured arrow", "fig, ax = plt.subplots()\nax.plot(days, temps)\nbest = int(np.argmax(temps))\nax.annotate('Hottest day', xy=(days[best], temps[best]), xytext=(days[best] - 1.5, temps[best] + 1), arrowprops=dict(arrowstyle='->', color='black'))"],
    ["ref-lines", "np.mean and a hex colour", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.axhline(np.mean(temps), color='#808080', ls='--', label='Average')\nax.axvspan(5.5, 7.5, color='gold', alpha=0.3)\nax.legend()"],
    ["imshow", "pyplot style", "plt.imshow(heat, cmap='hot')\nplt.title('Heat map')"],
    ["df-plot", "title and ylabel as df.plot arguments", "ax = df.plot(x='year', y=['phones', 'tablets'], title='Devices', ylabel='Items sold')"],
    ["df-bar", "set_index first", "fig, ax = plt.subplots()\ndf.set_index('year').plot(kind='bar', stacked=True, ax=ax)\nax.set_ylabel('Items sold')"],
];

// ---------- the harness must say exactly what is different: [mission id, code, a regex the message must match] ----------
const MESSAGES: [string, string, RegExp][] = [
    ["three-devices", "fig, ax = plt.subplots()\nax.plot(years, phones, label='Phones')\nax.plot(years, tablets, label='Tablets')\nax.plot(years, laptops, linestyle=':', label='Laptops')\nax.legend()", /^Line 2 is solid, but the target's is dashed\.$/],
    ["line-style", "fig, ax = plt.subplots()\nax.plot(days, temps, color='red', linestyle='--', linewidth=3, marker='o')", /^Line 1 is red \(#ff0000\), but the target's is green \(#008000\)\.$/],
    ["line-style", "fig, ax = plt.subplots()\nax.plot(days, temps, color='green', linestyle='--', linewidth=3)", /^Line 1 has no markers, but the target's has circle markers \(o\)\.$/],
    ["log-scale", "x = np.arange(1, 9)\ny = 3.0 ** x\nfig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(x, y)\nleft.set_title('Linear')\nright.plot(x, y)\nright.set_title('Log')", /^In subplot 2 \(row 1, column 2\), the y axis is on a linear scale, but the target uses a log scale\.$/],
    ["bar", "fig, ax = plt.subplots()\nax.barh(months, sales, color='teal')\nax.set_title('Sales per month')\nax.set_ylabel('Items sold')", /^Your bars are horizontal, but the target's are vertical\. Use ax\.bar\(\)\.$/],
    ["hist", "fig, ax = plt.subplots()\nax.hist(scores)\nax.set_xlabel('Mark')\nax.set_ylabel('Pupils')", /^Your histogram has 10 bins, but the target has 12 bins\./],
    ["labels-title", "plt.plot(days, temps)\nplt.title('Temperature this week')\nplt.xlabel('Temperature (C)')\nplt.ylabel('Day')", /^The x label and the y label look swapped\./],
    ["two-lines", "fig, ax = plt.subplots()\nax.plot(months, sales)\nax.plot(months, costs)", /^The target has a legend, but yours does not\./],
    ["grid-axes", "fig, ax = plt.subplots(figsize=(9, 4))\nax.plot(days, temps)", /^Your figure has 1 plot area \(axes\), but the target has 2\.$/],
    ["grid-axes", "fig, (left, right) = plt.subplots(2, 1, figsize=(9, 4))\nleft.plot(days, temps)\nright.bar(days, rain)", /^Your axes sit in a 2 x 1 \(rows x columns\) grid, but the target uses 1 x 2 \(rows x columns\)\.$/],
    ["grid-axes", "fig, (left, right) = plt.subplots(1, 2, figsize=(9, 4))\nleft.plot(days, temps)\nleft.set_title('Rain')\nright.bar(days, rain)", /^In subplot 1 \(row 1, column 1\), the title is 'Rain', but the target's is 'Temperature'\.$/],
    ["twinx", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.plot(days, rain)", /^The target has a second axis that shares the x axis \(ax\.twinx\(\)\)/],
    ["step", "fig, ax = plt.subplots()\nax.plot(hours, battery)\nax.set_title('Battery')", /use ax\.step\(\)/],
    ["scatter", "fig, ax = plt.subplots()\nax.scatter(height, weight)\nax.set_xlabel('Height (cm)')\nax.set_ylabel('Weight (kg)')", /^The target's points have different sizes, but yours are all the same size\./],
    ["colorbar", "fig, ax = plt.subplots()\nim = ax.imshow(heat, cmap='plasma')", /^The target has a colour bar \(fig\.colorbar\), but yours does not\.$/],
    ["style-sheet", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_title('Temperature this week')", /^The background of your plot is white \(#ffffff\), but the target's is #e5e5e5\. A style sheet changes it/],
    ["save-show", "fig, ax = plt.subplots()\nax.plot(days, rain)\nax.set_title('Rain this week')", /^I did not find the file chart\.png\./],
    ["first-line", "x = 1", /^I could not find a figure\./],
    ["pie", "fig, ax = plt.subplots()\nax.pie(pet_counts, labels=pets, autopct='%1.0f%%')\nax.set_title('Pets in the class')", /^The slices start at a different angle\./],
    ["dashboard", "fig, axs = plt.subplots(2, 2, figsize=(8, 6))\naxs[0, 0].plot(days, temps)\naxs[0, 0].set_title('Temperature')\naxs[0, 1].bar(days, rain)\naxs[0, 1].set_title('Rain')\naxs[1, 0].hist(scores, bins=12)\naxs[1, 0].set_title('Marks')\naxs[1, 1].scatter(height, weight)\naxs[1, 1].set_title('Pupils')\nfig.suptitle('Studio dashboard')", /constrained layout/],
    ["ticks", "fig, ax = plt.subplots()\nax.plot(days, temps)\nax.set_xticks(days)\nax.set_xticklabels(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])\nax.tick_params(axis='x', rotation=45)\nax.set_yticks([10, 15, 20, 25, 30])", /^The x tick labels read \[Sun, Mon, Tue, Wed, Thu, Fri\, \.\.\.\], but the target's read \[Mon, Tue/],
    ["format-string", "fig, ax = plt.subplots()\nax.plot(days, rain, color='red', linestyle=':', marker='^')", /one short format string/],
    ["oo-style", "plt.plot(days, rain)\nplt.title('Rain this week')\nplt.xlabel('Day')\nplt.ylabel('Rain (mm)')", /plt\.subplots\(\)/],
];

let py: PyodideInterface;
const call = (req: object): RunResult => {
    py.globals.set("_req", JSON.stringify(req));
    return JSON.parse(py.runPython("handle_json(_req)")) as RunResult;
};
const byId = (id: string) => {
    const m = missions.find((x) => x.id === id);
    if (!m) throw new Error("no mission " + id);
    return m;
};
const play = (id: string, code: string) => {
    const m = byId(id);
    return call({ code, solution: m.solution, check: m.check, pandas: !!m.pandas });
};
/** The solution with the data of the visible variant typed in at the top, like a player who copies the numbers */
const hardCoded = (id: string) => {
    py.globals.set("_code", byId(id).solution);
    return py.runPython(`
d = build_data(0, True)
def lit(v):
    if isinstance(v, np.ndarray):
        return "np.array(%r)" % (v.tolist(),)
    if isinstance(v, list) and v and isinstance(v[0], np.ndarray):
        return "[" + ", ".join(lit(x) for x in v) + "]"
    if hasattr(v, "to_dict"):
        return "pd.DataFrame(%r)" % (v.to_dict("list"),)
    return repr(v)
head = ["import datetime"]
for n in d:
    if re.search(r"\\b%s\\b" % n, _code):
        head.append("%s = %s" % (n, lit(d[n])))
"\\n".join(head) + "\\n" + _code
`) as string;
};
const hardRun = (id: string) => play(id, hardCoded(id));
const NO_DATA = new Set(["log-scale"]); // this mission makes its own numbers

/** How many things the given aspect of the harness gets wrong: wrong answers accepted for the given missions. */
function slip(ids: string[]): number {
    let n = 0;
    for (const [id, , code] of WRONG) {
        if (ids.includes(id) && play(id, code).passed) {
            n++;
            break;
        }
    }
    return n;
}

async function main() {
    const t0 = Date.now();
    py = await loadPyodide();
    await py.loadPackage(["numpy", "matplotlib", "pandas"]);
    const loaded = Date.now() - t0;
    py.runPython(HARNESS);

    // ---------- the missions as data ----------
    const ids = missions.map((m) => m.id);
    eq("ids are unique", new Set(ids).size, ids.length);
    eq("worlds", WORLDS.length, 9);
    for (let w = 0; w < WORLDS.length; w++) {
        const n = missions.filter((m) => m.world === w).length;
        if (n < 2) fail(`world ${w + 1} has only ${n} missions`);
        eq(`world ${w + 1} starts at its first mission`, missions[worldStart(w)].world, w);
    }
    eq("missions are in world order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), true);
    for (const m of missions) {
        const all = [m.id, m.title, m.story, m.goal, m.hint, m.learned, m.starter, m.solution, m.quiz.question, ...m.quiz.options].join("\n");
        if (new Set(m.quiz.options).size !== 3) fail(`${m.id}: the quiz needs 3 different options`);
        if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${m.id}: the quiz answer is not an option`);
        if (!m.hint || !m.story || !m.goal || !m.learned || !m.icon) fail(`${m.id}: a text is empty`);
        if (all.includes("—") || all.includes("\r")) fail(`${m.id}: has an em-dash or a CR`);
        if (m.starter.includes("\t")) fail(`${m.id}: tab in the starter`);
        if (!m.check.look.length) fail(`${m.id}: nothing is checked`);
    }
    eq("rank at 0", rankFor(0, missions.length).title, "Doodler");
    eq("rank at the end", rankFor(missions.length, missions.length).title, "Plot Master");
    const starts = WORLDS.map((_, w) => worldStart(w));
    for (const r of RANKS) if (r.from > 0 && !starts.includes(r.from)) fail(`rank ${r.title} does not start at a world`);
    const quizAnswers = [0, 1, 2].map((k) => missions.filter((m) => m.quiz.answer === k).length);
    if (Math.min(...quizAnswers) < missions.length / 6) fail(`the right quiz answer is not spread over the options: ${quizAnswers}`);

    // ---------- the data ----------
    const dataFacts = JSON.parse(
        py.runPython(`
f = {}
d0, d1, d0b = build_data(0, True), build_data(1, True), build_data(0, True)
def same(a, b):
    if hasattr(a, "equals"):
        return a.equals(b)
    if isinstance(a, list) and a and isinstance(a[0], np.ndarray):
        return all(np.array_equal(x, y) for x, y in zip(a, b))
    return bool(np.array_equal(np.asarray(a), np.asarray(b)))
f["deterministic"] = all(same(d0[k], d0b[k]) for k in d0)
f["same names"] = list(d0) == list(d1)
f["same shapes"] = all(np.shape(d0[k]) == np.shape(d1[k]) for k in d0 if k not in ("marks", "df"))
differ = sorted(k for k in d0 if same(d0[k], d1[k]))
f["the variants differ in every random series"] = all(k in ("days", "months", "years", "class_names", "trials", "hours", "xs", "ys", "dates") for k in differ)
f["temps are in a sensible range"] = all(12 <= t <= 22 for t in d0["temps"] + d1["temps"])
f["scores are marks"] = bool(d0["scores"].min() >= 0 and d0["scores"].max() <= 100 and d1["scores"].min() >= 0 and d1["scores"].max() <= 100)
f["hist has all 12 bins filled in both variants"] = all(bool((np.histogram(d["scores"], bins=12)[0] > 0).all()) for d in (d0, d1))
f["the hottest day is not always the same"] = d0["temps"].index(max(d0["temps"])) != d1["temps"].index(max(d1["temps"]))
f["the hottest day is not the first or the last"] = all(0 < d["temps"].index(max(d["temps"])) < 6 for d in (d0, d1))
f["pets differ between variants"] = d0["pets"] != d1["pets"] and d0["fruits"] != d1["fruits"]
f["tablets stay positive"] = all(min(d["tablets"]) > 0 for d in (d0, d1))
f["battery goes down"] = all(d["battery"] == sorted(d["battery"], reverse=True) for d in (d0, d1))
f["dates are 30 days in a row"] = all([(b - a).days for a, b in zip(d["dates"], d["dates"][1:])] == [1] * 29 for d in (d0, d1))
f["Z is a 40 by 40 hill with its top in different places"] = d0["Z"].shape == (40, 40) and tuple(np.unravel_index(d0["Z"].argmax(), d0["Z"].shape)) != tuple(np.unravel_index(d1["Z"].argmax(), d1["Z"].shape))
f["df matches the lists"] = list(d0["df"].columns) == ["year", "phones", "tablets", "laptops"] and d0["df"]["phones"].tolist() == d0["phones"]
f["pupils: weight follows height"] = abs(float(np.corrcoef(d0["height"], d0["weight"])[0, 1])) > 0.7
json.dumps(f)
`),
    ) as Record<string, unknown>;
    for (const [k, v] of Object.entries(dataFacts)) if (v !== true) fail(`data: ${k}`);
    const factCount = Object.keys(dataFacts).length;
    // every name the missions use is documented in the Data tab
    const documented = new Set(DATA_INFO.flatMap((d) => d.names.split(",").map((s) => s.trim())));
    const known = JSON.parse(py.runPython("json.dumps(sorted(build_data(0, True).keys()))")) as string[];
    for (const k of known) if (!documented.has(k)) fail(`the Data tab does not list ${k}`);
    for (const k of documented) if (!known.includes(k)) fail(`the Data tab lists ${k}, which does not exist`);

    // ---------- the cheat sheet only shows things that exist in this matplotlib ----------
    py.globals.set("_cheat", JSON.stringify({ styles: STYLES, cmaps: CMAPS, formats: FORMAT.examples.map((e) => e[0].slice(1, -1)) }));
    const cheat = JSON.parse(
        py.runPython(`
c = json.loads(_cheat)
bad = [s for s in c["styles"] if s not in plt.style.available]
bad += [m for m in c["cmaps"] if m not in plt.colormaps()]
for f in c["formats"]:
    fig, ax = plt.subplots()
    try:
        ax.plot([1, 2, 3], [1, 2, 3], f)
    except Exception as e:
        bad.append(f)
    plt.close("all")
json.dumps(bad)
`),
    ) as string[];
    for (const b of cheat) fail(`cheat sheet: ${b} does not exist in matplotlib 3.5.2`);
    for (const [ch] of [...FORMAT.colours, ...FORMAT.lines, ...FORMAT.markers]) {
        py.globals.set("_f", ch);
        const ok = py.runPython(`
import matplotlib.colors as _mc, matplotlib.lines as _ml
ok = _f in _mc.BASE_COLORS or _f in _ml.Line2D.lineStyles or _f in _ml.Line2D.markers
ok
`) as boolean;
        if (!ok) fail(`cheat sheet: format character ${ch} is not a matplotlib colour, line or marker`);
    }
    for (const g of CALLS) for (const [code] of g.rows) if (/…/.test(code)) fail(`cheat sheet: ${code} has a stray character`);

    // ---------- the figure comparison, on its own ----------
    const cmp = JSON.parse(
        py.runPython(`
bad, count = [], [0]
def ck(name, cond):
    count[0] += 1
    if not cond:
        bad.append(name)
def fig_of(code):
    r = _run_code(code, 0, False)
    assert not r["err"], r["err"]
    return facts(r["fig"])
def cmpc(a, b, look):
    return compare_figs(fig_of(a), fig_of(b), look)
base = "fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6])\\n"
ck("the same figure", cmpc(base, base, ["axes", "lines", "text", "legend", "lim", "scale", "ticks", "ticklabels", "grid"]) is None)
ck("data noise below the tolerance", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6.0000001])", base, ["lines"]) is None)
ck("a real data difference", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6.1])", base, ["lines"]) is not None)
ck("the point is named", "point 3" in (cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6.1])", base, ["lines"]) or ""))
ck("a colour name and its hex are the same", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], color='red')", "fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], color='#ff0000')", ["lines"]) is None)
ck("C0 is the default colour", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], color='C0')", base, ["lines"]) is None)
ck("the format string is the same as keywords", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], 'r--o')", "fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], color='red', linestyle='dashed', marker='o')", ["lines"]) is None)
ck("lw is linewidth", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], lw=3)", "fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], linewidth=3)", ["lines"]) is None)
ck("an unlisted detail is not compared", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2, 3], [4, 5, 6], color='red')", base, ["lines:data"]) is None)
ck("the same figure with the title as a detail", cmpc(base + "ax.set_title('a')", base + "ax.set_title('b')", ["text:xlabel"]) is None and cmpc(base + "ax.set_title('a')", base + "ax.set_title('b')", ["text:title"]) is not None)
ck("pyplot and object-oriented draw the same figure", cmpc("plt.plot([1, 2, 3], [4, 5, 6])\\nplt.title('t')", base + "ax.set_title('t')", ["axes", "lines", "text"]) is None)
ck("log scale is seen", cmpc(base + "ax.set_yscale('log')", base, ["scale"]) is not None and cmpc(base + "ax.set_yscale('log')", base + "ax.set_yscale('log')", ["scale"]) is None)
ck("limits are seen", cmpc(base + "ax.set_xlim(0, 5)", base, ["lim"]) is not None and cmpc(base + "ax.set_xlim(0, 5)", base + "ax.set_xlim(0, 5)", ["lim"]) is None)
ck("an inverted axis is named", "other way" in (cmpc(base + "ax.invert_yaxis()", base, ["lim"]) or ""))
ck("ticks are seen", cmpc(base + "ax.set_xticks([1, 3])", base, ["ticks"]) is not None)
ck("tick labels are seen", cmpc(base + "ax.set_xticks([1, 2, 3])\\nax.set_xticklabels(['a', 'b', 'c'])", base + "ax.set_xticks([1, 2, 3])\\nax.set_xticklabels(['a', 'b', 'd'])", ["ticklabels"]) is not None)
ck("grid lines are seen", cmpc(base + "ax.grid(True)", base, ["grid"]) is not None)
ck("figure size is seen", cmpc("fig, ax = plt.subplots(figsize=(4, 3))", "fig, ax = plt.subplots(figsize=(5, 3))", ["size:size"]) is not None)
ck("dpi is seen", cmpc("fig, ax = plt.subplots(dpi=50)", "fig, ax = plt.subplots(dpi=100)", ["size:dpi"]) is not None)
ck("equal aspect is seen", cmpc(base + "ax.set_aspect('equal')", base, ["aspect"]) is not None)
ck("tight_layout counts as a layout", cmpc("fig, axs = plt.subplots(1, 2)\\nfig.tight_layout()", "fig, axs = plt.subplots(1, 2)\\nfig.tight_layout()", ["layout"]) is None and cmpc("fig, axs = plt.subplots(1, 2)", "fig, axs = plt.subplots(1, 2)\\nfig.tight_layout()", ["layout"]) is not None)
ck("constrained layout is seen", cmpc("fig, axs = plt.subplots(1, 2)", "fig, axs = plt.subplots(1, 2, constrained_layout=True)", ["layout:constrained"]) is not None)
ck("bars: heights", cmpc("fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2])", "fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 3])", ["bars"]) is not None)
ck("bars: colours", cmpc("fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2], color='red')", "fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2], color='blue')", ["bars"]) is not None)
ck("bars: barh is not bar", "horizontal" in (cmpc("fig, ax = plt.subplots()\\nax.barh(['a', 'b'], [1, 2])", "fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2])", ["bars"]) or ""))
ck("bars: widths", cmpc("fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2], width=0.5)", "fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2])", ["bars"]) is not None)
ck("bars: stacking is seen", "bottom" in (cmpc("fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2])\\nax.bar(['a', 'b'], [1, 2])", "fig, ax = plt.subplots()\\nax.bar(['a', 'b'], [1, 2])\\nax.bar(['a', 'b'], [1, 2], bottom=[1, 2])", ["bars:stack"]) or ""))
ck("hist: bins", "3 bins" in (cmpc("fig, ax = plt.subplots()\\nax.hist([1, 2, 3, 4, 5, 6], bins=2)", "fig, ax = plt.subplots()\\nax.hist([1, 2, 3, 4, 5, 6], bins=3)", ["bars:hist"]) or ""))
ck("scatter: points", cmpc("fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4])", "fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 5])", ["scatter"]) is not None)
ck("scatter: sizes", cmpc("fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], s=10)", "fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], s=[10, 50])", ["scatter"]) is not None)
ck("scatter: one colour", cmpc("fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], color='red')", "fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], color='green')", ["scatter"]) is not None)
ck("scatter: colour map", cmpc("fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], c=[1, 2], cmap='hot')", "fig, ax = plt.subplots()\\nax.scatter([1, 2], [3, 4], c=[1, 2], cmap='cool')", ["scatter"]) is not None)
ck("legend: labels", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2], label='a')\\nax.legend()", "fig, ax = plt.subplots()\\nax.plot([1, 2], label='b')\\nax.legend()", ["legend"]) is not None)
ck("legend: none vs some", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2], label='a')", "fig, ax = plt.subplots()\\nax.plot([1, 2], label='a')\\nax.legend()", ["legend"]) is not None)
ck("pie: slices", cmpc("fig, ax = plt.subplots()\\nax.pie([1, 2, 3])", "fig, ax = plt.subplots()\\nax.pie([1, 2, 4])", ["wedges"]) is not None)
ck("image: colour map", cmpc("fig, ax = plt.subplots()\\nax.imshow([[1, 2], [3, 4]], cmap='hot')", "fig, ax = plt.subplots()\\nax.imshow([[1, 2], [3, 4]])", ["images"]) is not None)
ck("colour bar", cmpc("fig, ax = plt.subplots()\\nim = ax.imshow([[1, 2], [3, 4]])", "fig, ax = plt.subplots()\\nim = ax.imshow([[1, 2], [3, 4]])\\nfig.colorbar(im, ax=ax)", ["colorbar"]) is not None)
ck("annotation: arrow", cmpc("fig, ax = plt.subplots()\\nax.annotate('a', (1, 1))", "fig, ax = plt.subplots()\\nax.annotate('a', (1, 1), xytext=(2, 2), arrowprops=dict(arrowstyle='->'))", ["annot:text,pos,arrow"]) is not None)
ck("annotation: target point", cmpc("fig, ax = plt.subplots()\\nax.annotate('a', (1, 1))", "fig, ax = plt.subplots()\\nax.annotate('a', (1, 2))", ["annot"]) is not None)
ck("twin axes are seen", cmpc("fig, ax = plt.subplots()\\nax.plot([1, 2])", "fig, ax = plt.subplots()\\nax.plot([1, 2])\\nax.twinx().plot([3, 4])", ["twin"]) is not None)
ck("shared x is seen", cmpc("fig, axs = plt.subplots(2, 1)", "fig, axs = plt.subplots(2, 1, sharex=True)", ["share:x"]) is not None)
ck("grids of axes: 1x2 is not 2x1", "2 x 1" in (cmpc("fig, axs = plt.subplots(2, 1)", "fig, axs = plt.subplots(1, 2)", ["axes"]) or ""))
ck("mosaic spans", cmpc("fig, axd = plt.subplot_mosaic('AB;CC')", "fig, axd = plt.subplot_mosaic('AA;BC')", ["axes"]) is not None)
ck("which subplot is named", "subplot 2" in (cmpc("fig, axs = plt.subplots(1, 2)\\naxs[0].plot([1, 2])\\naxs[1].plot([1, 2])", "fig, axs = plt.subplots(1, 2)\\naxs[0].plot([1, 2])\\naxs[1].plot([1, 3])", ["lines"]) or ""))
ck("the style sheet changes the background", cmpc("plt.style.use('ggplot')\\nfig, ax = plt.subplots()", "fig, ax = plt.subplots()", ["style"]) is not None)
ck("axes off is seen", cmpc(base + "ax.axis('off')", base, ["axison"]) is not None)
json.dumps([bad, count[0]])
`),
    ) as [string[], number];
    for (const b of cmp[0]) fail(`compare: ${b}`);
    const cmpCount = cmp[1];

    // ---------- every mission ----------
    for (const m of missions) {
        const s = play(m.id, m.starter);
        if (s.passed) fail(`${m.id}: the starter already passes`);
        else if (s.error) fail(`${m.id}: the starter crashes: ${s.error}`);
        else if (!s.message) fail(`${m.id}: the starter fails without a message`);
        if (!s.image) fail(`${m.id}: the starter figure is not shown`);
        if (!s.target) fail(`${m.id}: there is no target figure`);

        const r = play(m.id, m.solution);
        if (!r.passed) fail(`${m.id}: the solution fails: ${r.error || r.message}`);
        if (!r.image || !r.target) fail(`${m.id}: the solution figures are not shown`);
        if (r.image && !r.image.startsWith("iVBOR")) fail(`${m.id}: the figure is not a PNG`);

        if (!NO_DATA.has(m.id)) {
            const h = hardRun(m.id);
            if (h.passed) fail(`${m.id}: an answer with the visible data typed in passes`);
            else if (!h.message.startsWith("It works on the data you can see")) fail(`${m.id}: the typed-in answer should work on the visible data and fail on the hidden data, but got: ${h.error || h.message}`);
        }
    }

    // ---------- wrong answers and alternatives ----------
    const rejectedWith = new Map<string, number>();
    for (const [id, why, code] of WRONG) {
        const r = play(id, code);
        if (r.passed) fail(`${id}: this wrong answer passes (${why})`);
        else if (!r.error && !r.message) fail(`${id}: the wrong answer (${why}) is rejected without a word`);
        else if (r.error) fail(`${id}: the wrong answer (${why}) crashes instead of being compared: ${r.error}`);
        rejectedWith.set(id, (rejectedWith.get(id) ?? 0) + 1);
    }
    for (const m of missions) if (!rejectedWith.has(m.id)) fail(`${m.id}: no wrong answer is tried`);
    for (const [id, why, code] of ALSO_RIGHT) {
        const r = play(id, code);
        if (!r.passed) fail(`${id}: a correct answer (${why}) is refused: ${r.error || r.message}`);
    }

    // ---------- the messages ----------
    let msgCount = 0;
    const eqm = (name: string, got: unknown, want: unknown) => {
        msgCount++;
        if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    };
    for (const [id, code, re] of MESSAGES) {
        const r = play(id, code);
        msgCount++;
        if (!re.test(r.error + r.message)) fail(`${id}: the message is "${r.error + r.message}", which does not match ${re}`);
    }
    eqm("the line number of an error", /^line 3:/.test(play("first-line", "x = 1\ny = 2\nplt.nope()").error), true);
    eqm("a syntax error", /^line 1: SyntaxError/.test(play("first-line", "plt.plot(days, temps").error), true);
    eqm("a typo in a name is explained", /NameError: name 'tempz' is not defined/.test(play("first-line", "plt.plot(days, tempz)").error), true);
    eqm("print output is returned", play("first-line", "print('hello')\nplt.plot(days, temps)").output, "hello\n");
    eqm("the player's figure is a PNG", play("first-line", "plt.plot(days, temps)").image?.startsWith("iVBOR"), true);
    eqm("the target is a PNG even when the code crashes", play("first-line", "plt.nope()").target?.startsWith("iVBOR"), true);
    eqm("a wrong answer does not hide the player's picture", play("first-line", "plt.plot(days, rain)").image?.startsWith("iVBOR"), true);
    eqm("plt.show() is harmless", play("first-line", "plt.plot(days, temps)\nplt.show()").passed, true);
    eqm("the code runs fresh every time", [play("first-line", "plt.plot(days, rain)").passed, play("first-line", "plt.plot(days, temps)").passed], [false, true]);
    eqm("a second figure does not leak into the next run", play("first-line", "plt.figure()\nplt.figure()\nplt.plot(days, temps)").passed, true);
    eqm("rcParams are reset between runs", [play("style-sheet", "plt.rcParams['axes.facecolor'] = 'black'\nfig, ax = plt.subplots()\nax.plot(days, temps)").passed, play("first-line", "plt.plot(days, temps)").passed], [false, true]);
    eqm("a crash on the hidden data is reported", /second set of data/.test(play("first-line", "plt.plot(days, temps)\nif temps[0] > 15:\n    plt.nope()").error + play("first-line", "plt.plot(days, temps)\nassert temps[0] < 15").error), true);
    eqm("subplots with several axes gives a hint", /NumPy array of axes/.test(play("grid-axes", "fig, axs = plt.subplots(1, 2)\naxs.plot(days, temps)").error), true);
    eqm("one axes is not subscriptable gives a hint", /one Axes/.test(play("first-line", "fig, ax = plt.subplots()\nax[0].plot(days, temps)").error), true);
    eqm("pandas missions get a pd and a df", play("df-plot", "print(type(pd).__name__, list(df.columns))\nax = df.plot(x='year', y=['phones', 'tablets'])").output, "module ['year', 'phones', 'tablets', 'laptops']\n");
    eqm("the warm-up op works", JSON.parse(py.runPython(`handle_json('{"op": "warm"}')`)).ok, true);
    eqm("the target op returns a PNG", (JSON.parse(py.runPython(`handle_json(json.dumps({"op": "target", "solution": "plt.plot(days, temps)"}))`)).target as string).startsWith("iVBOR"), true);
    eqm("forbid is applied", play("first-line", "plt.plot(days, temps)").passed, true);
    const forbidden = call({ code: "plt.plot(days, temps)  # a comment\nimport os", solution: "plt.plot(days, temps)", check: { look: ["axes"], forbid: [["import os", "no os please"]] } });
    eqm("forbid message", forbidden.message, "no os please");
    const commented = call({ code: "plt.plot(days, temps)  # import os", solution: "plt.plot(days, temps)", check: { look: ["axes"], forbid: [["import os", "no os please"]] } });
    eqm("a banned word in a comment is fine", commented.passed, true);
    const extra = call({ code: "plt.plot(days, temps)", solution: "plt.plot(days, temps)", check: { look: ["axes"], extra: "assert len(fig.axes) == 2, 'two axes please'" } });
    eqm("extra assertions", extra.message, "two axes please");

    // ---------- the tests themselves must be able to fail: break the harness and see a wrong answer get through ----------
    eq("the real harness lets no wrong answer through (spot check)", slip(["first-line", "line-style", "bar", "grid-axes"]), 0);
    const mutants: [string, string, string, string[]][] = [
        ["line y values are not compared", 'if not _close(x["y"], y["y"]):', "if False:", ["first-line"]],
        ["line x values are not compared", 'if not _close(x["x"], y["x"]):', "if False:", ["first-line"]],
        ["line colours are not compared", 'if "color" in want and not _samecolor(x["color"], y["color"]):\n                return "%s is %s, but the target\'s is %s." % (who, _cname', "if False:\n                return \"%s is %s, but the target's is %s.\" % (who, _cname", ["line-style"]],
        ["line styles are not compared", 'if "ls" in want and x["ls"] != y["ls"]:', "if False:", ["line-style", "three-devices", "ref-lines", "errorbar"]],
        ["markers are not compared", 'if "marker" in want and x["marker"] != y["marker"]:', "if False:", ["line-style"]],
        ["line widths are not compared", 'if "lw" in want and abs(x["lw"] - y["lw"]) > 0.05:', "if False:", ["line-style"]],
        ["the drawstyle is not compared", 'if "ds" in want and x["ds"] != y["ds"]:', "if False:", ["step"]],
        ["the number of lines is not compared", "if len(la) != len(lb):", "if False:", ["first-line"]],
        ["the legend is not required", 'if lb is not None and la is None:\n            return "The target has a legend', 'if lb is not None and la is None:\n            return None\n        if False:\n            return "The target has a legend', ["two-lines"]],
        ["legend labels are not compared", 'if "labels" in want and la["labels"] != lb["labels"]:', "if False:", ["two-lines", "stacked"]],
        ["legend places are not compared", 'if "loc" in want and la["loc"] != lb["loc"]:', "if False:", ["legend-place"]],
        ["legend columns are not compared", 'if "ncol" in want and la["ncol"] != lb["ncol"]:', "if False:", ["legend-place"]],
        ["legend titles are not compared", 'if "title" in want and la["title"] != lb["title"]:', "if False:", ["legend-place"]],
        ["bar heights are not compared", 'if "size" in want and abs(x[len_key] - y[len_key])', 'if False and abs(x[len_key] - y[len_key])', ["bar", "hist"]],
        ["stacking is not compared", 'if ("stack" in want or "pos" in want) and abs(', "if False and abs(", ["stacked"]],
        ["bar colours are not compared", 'y[base_key]))\n            if "color" in want and not _samecolor(', 'y[base_key]))\n            if False and not _samecolor(', ["bar"]],
        ["bars are not compared at all", "def _cmp_bars(g, w, o):\n", "def _cmp_bars(g, w, o):\n    return None\n", ["bar", "barh", "stacked", "hist"]],
        ["scatter points are not compared", 'if "pos" in want and not _close(x["off"], y["off"]):', "if False:", ["scatter"]],
        ["scatter sizes are not compared", "if not _close(ga, gb):", "if False:", ["scatter"]],
        ["scatter colour maps are not compared", "if x[\"cmap\"] != y[\"cmap\"]:", "if False:", ["scatter"]],
        ["the colour bar is not compared", 'if len(g["cbars"]) != len(w["cbars"]):', "if False:", ["scatter", "colorbar", "contour"]],
        ["colour bar labels are not compared", 'if "label" in _opts(o, "") and g["cbars"]', 'if False and g["cbars"]', ["colorbar"]],
        ["the pie start angle is not compared", 'if "angle" in want and abs(', "if False and abs(", ["pie"]],
        ["notes are not compared", "def _cmp_annot(g, w, o):\n", "def _cmp_annot(g, w, o):\n    return None\n", ["annotate", "pie"]],
        ["arrows are not compared", 'if "arrow" in want and x["arrow"] != y["arrow"]:', "if False:", ["annotate"]],
        ["axes are not counted", "def _cmp_axes(g, w, o):\n", "def _cmp_axes(g, w, o):\n    return None\n", ["grid-axes", "mosaic", "share-axes"]],
        ["the grid shape is not compared", "if gp != wp:", "if False:", ["grid-axes", "share-axes", "mosaic"]],
        ["titles are not compared", 'if key in want and a[key].strip() != b[key].strip():', "if False:", ["labels-title", "bar", "grid-axes"]],
        ["the figure title is not compared", 'if "suptitle" in want and g["suptitle"].strip() != w["suptitle"].strip():', "if False:", ["dashboard"]],
        ["limits are not compared", "if not _close(la, lb):", "if False:", ["limits"]],
        ["scales are not compared", 'if k in want and a[k + "scale"] != b[k + "scale"]:', "if False:", ["log-scale"]],
        ["tick labels are not compared", 'if k in want and a[k + "labels"] != b[k + "labels"]:', "if False:", ["ticks", "boxplot"]],
        ["tick label rotation is not compared", 'if abs(a[k + "rot"] - b[k + "rot"]) > 0.5:', "if False:", ["ticks", "dates"]],
        ["shared axes are not compared", 'if k in want and a["share" + k] != b["share" + k]:', "if False:", ["share-axes"]],
        ["the figure size is not compared", '"size" in want and not _close(g["size"], w["size"])', "False", ["grid-axes", "share-axes", "dashboard"]],
        ["the constrained layout is not compared", 'if g["constrained"] != w["constrained"]:', "if False:", ["dashboard"]],
        ["image colour maps are not compared", 'if "cmap" in want and x["cmap"] != y["cmap"]:', "if False:", ["imshow", "colorbar"]],
        ["image data is not compared", 'if "data" in want and not _close(x["arr"], y["arr"]):', "if False:", ["imshow"]],
        ["shape colours are not compared", 'if "color" in want and not _samecolor(x["color"], y["color"]):\n                return "Shape', 'if False:\n                return "Shape', ["fill-between", "contour"]],
        ["the save check is skipped", 'if chk.get("saved") and chk["saved"] not in r["saved"]:', "if False:", ["save-show"]],
        ["required code is optional", "if not re.search(pattern, plain):", "if False:", ["oo-style", "format-string", "df-bar"]],
        ["the figure comparison always agrees", "m = _ASPECTS[name](got, want, opts)", "m = None", ["first-line", "bar", "grid-axes"]],
    ];
    let killed = 0;
    for (const [what, from, to, mids] of mutants) {
        if (!HARNESS.includes(from)) {
            fail(`mutant "${what}": the text to break was not found`);
            continue;
        }
        py.runPython(HARNESS.replace(from, to));
        if (slip(mids) === 0) fail(`mutant "${what}": no wrong answer got through, so the tests did not notice`);
        else killed++;
    }
    // the hidden data must matter: only one variant tried
    {
        const from = "for variant in (0, 1):";
        if (!HARNESS.includes(from)) fail("mutant: the variant loop was not found");
        py.runPython(HARNESS.replace(from, "for variant in (0,):"));
        const gotThrough = missions.filter((m) => !NO_DATA.has(m.id) && hardRun(m.id).passed).length;
        if (gotThrough === 0) fail('mutant "only the visible data is tried": no typed-in answer got through, so the tests did not notice');
        else killed++;
    }
    py.runPython(HARNESS);
    eq("the real harness lets no wrong answer through (after the mutants)", slip(["first-line", "line-style", "bar", "grid-axes"]), 0);
    const mutantCount = mutants.length + 1;

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (failed) {
        console.log(`${failed} check(s) failed (${secs} s)`);
        process.exit(1);
    }
    console.log(
        `all good: ${missions.length} missions in ${WORLDS.length} worlds: every starter fails without an error, every solution passes on the visible and hidden data, ` +
            `${missions.length - NO_DATA.size} answers with the visible data typed in are caught on the hidden data, ${WRONG.length} wrong answers rejected, ${ALSO_RIGHT.length} alternative answers accepted, ` +
            `${MESSAGES.length} message wordings checked, ${factCount} data facts, ${cmpCount} figure comparison checks, ${msgCount} message checks, ${killed}/${mutantCount} harness mutants caught ` +
            `(matplotlib 3.5.2, numpy and pandas loaded in ${(loaded / 1000).toFixed(1)} s, total ${secs} s)`,
    );
}

main().catch((e) => {
    console.log(`✗ the test crashed: ${e instanceof Error ? e.stack : e}`);
    process.exit(1);
});
