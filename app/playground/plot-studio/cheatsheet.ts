// The "Cheat sheet" tab: the calls from the missions in one place. Checked against matplotlib 3.5.2.

export type CheatGroup = { title: string; rows: [string, string][] };

export const CALLS: CheatGroup[] = [
    {
        title: "Make a figure",
        rows: [
            ["fig, ax = plt.subplots()", "One Figure with one Axes. Start here."],
            ["fig, axs = plt.subplots(2, 2, figsize=(8, 6))", "A 2 x 2 grid. axs[row, column] picks one. figsize is (width, height) in inches."],
            ["plt.subplots(2, 1, sharex=True)", "Two rows that share the x axis."],
            ["plt.subplots(layout='constrained')", "Stops labels from overlapping. Older way: fig.tight_layout()."],
            ["fig, axd = plt.subplot_mosaic('AA;BC')", "Axes from a text picture. axd['A'] is an Axes."],
            ["fig.suptitle('...')", "A title for the whole figure."],
            ["fig.savefig('chart.png', dpi=200)", "Save to a file. Do it before plt.show()."],
        ],
    },
    {
        title: "Draw",
        rows: [
            ["ax.plot(x, y)", "A line. Options: color, linestyle, linewidth, marker, label."],
            ["ax.scatter(x, y, s=sizes, c=numbers, cmap='plasma')", "Dots. s is the size, c colours them by numbers."],
            ["ax.bar(names, heights, bottom=...)", "Vertical bars. bottom= stacks them."],
            ["ax.barh(names, lengths)", "Horizontal bars."],
            ["ax.hist(values, bins=12)", "Count values in 12 ranges."],
            ["ax.pie(values, labels=names, autopct='%1.0f%%')", "A pie with percentages."],
            ["ax.boxplot(list_of_arrays, labels=names)", "One box per array. (3.5 name: labels.)"],
            ["ax.fill_between(x, y1, y2, alpha=0.3)", "Fill an area. y2 defaults to 0."],
            ["ax.errorbar(x, y, yerr=err, fmt='o-', capsize=4)", "Points with error bars."],
            ["ax.step(x, y, where='post')", "A staircase."],
            ["im = ax.imshow(array2d, cmap='viridis')", "Numbers as coloured squares."],
            ["cs = ax.contourf(xs, ys, Z, levels=8)", "Filled contour bands."],
            ["ax = df.plot(x='year', y=['a', 'b'], kind='line')", "pandas plots. It returns an Axes. Pass ax=ax to use yours."],
        ],
    },
    {
        title: "Words and notes",
        rows: [
            ["ax.set_title('...')  ax.set_xlabel('...')  ax.set_ylabel('...')", "Title and axis labels (pyplot: plt.title, plt.xlabel, plt.ylabel)."],
            ["ax.plot(x, y, label='A')  ax.legend(loc='upper left', title='...', ncol=2)", "Label lines, then call legend once."],
            ["ax.annotate('text', xy=(x, y), xytext=(x2, y2), arrowprops=dict(arrowstyle='->'))", "A note with an arrow to xy."],
            ["ax.text(x, y, 'text')", "Plain text at a point."],
            ["ax.axhline(y)  ax.axvline(x)", "A line across the whole plot."],
            ["ax.axvspan(x1, x2, color='gold', alpha=0.3)", "Shade a band (axhspan for horizontal)."],
            ["fig.colorbar(im, ax=ax, label='...')", "The colour scale. im is what imshow or scatter returned."],
        ],
    },
    {
        title: "Control the axes",
        rows: [
            ["ax.set_xlim(0, 8)  ax.set_ylim(0, 30)", "Fix the window. Swap the numbers to flip an axis."],
            ["ax.set_yscale('log')", "Log scale (set_xscale for x)."],
            ["ax.set_xticks([...])  ax.set_xticklabels([...])", "Ticks first, then their words."],
            ["ax.tick_params(axis='x', rotation=45)", "Turn the tick labels."],
            ["ax.xaxis.set_major_formatter(mdates.DateFormatter('%d %b'))", "How dates read. fig.autofmt_xdate() tidies them."],
            ["ax2 = ax.twinx()", "A second y axis on the right. Same x."],
            ["ax.set_aspect('equal')", "One unit is as long on x as on y."],
            ["ax.grid(True)", "Grid lines."],
            ["plt.style.use('ggplot')", "A whole look. Call it before making the figure."],
        ],
    },
];

export const FORMAT = {
    colours: [
        ["b", "blue"],
        ["g", "green"],
        ["r", "red"],
        ["c", "cyan"],
        ["m", "magenta"],
        ["y", "yellow"],
        ["k", "black"],
        ["w", "white"],
    ] as [string, string][],
    lines: [
        ["-", "solid"],
        ["--", "dashed"],
        ["-.", "dash-dot"],
        [":", "dotted"],
    ] as [string, string][],
    markers: [
        ["o", "circle"],
        ["s", "square"],
        ["^", "triangle up"],
        ["v", "triangle down"],
        ["*", "star"],
        ["+", "plus"],
        ["x", "cross"],
        ["D", "diamond"],
        [".", "dot"],
    ] as [string, string][],
    examples: [
        ["'r--o'", "red, dashed, circles"],
        ["'g:^'", "green, dotted, triangles"],
        ["'k-'", "black solid line"],
        ["'b*'", "blue stars, no line"],
    ] as [string, string][],
};

export const STYLES = ["ggplot", "dark_background", "bmh", "fivethirtyeight", "grayscale", "seaborn"];
export const CMAPS = ["viridis", "plasma", "hot", "gray", "coolwarm", "Blues", "RdYlGn"];

export const STYLE_COMPARE: { what: string; pyplot: string; oo: string }[] = [
    { what: "make the figure", pyplot: "(plt.plot makes one for you)", oo: "fig, ax = plt.subplots()" },
    { what: "draw a line", pyplot: "plt.plot(x, y)", oo: "ax.plot(x, y)" },
    { what: "title", pyplot: "plt.title('T')", oo: "ax.set_title('T')" },
    { what: "x label", pyplot: "plt.xlabel('X')", oo: "ax.set_xlabel('X')" },
    { what: "limits", pyplot: "plt.xlim(0, 8)", oo: "ax.set_xlim(0, 8)" },
    { what: "ticks", pyplot: "plt.xticks([1, 2])", oo: "ax.set_xticks([1, 2])" },
    { what: "two plots", pyplot: "plt.subplot(1, 2, 1) ... plt.subplot(1, 2, 2)", oo: "fig, (a, b) = plt.subplots(1, 2)" },
];

export const MISTAKES: [string, string][] = [
    ["plt.subplot vs plt.subplots", "subplots (with an s) makes the figure and all the axes and returns them. subplot (no s) adds one plot at a time, the old way."],
    ["set_ on an Axes", "ax.set_title, ax.set_xlabel and ax.set_xlim. With pyplot there is no set_: plt.title, plt.xlabel, plt.xlim."],
    ["axs.plot on an array", "With 2 or more plots, plt.subplots gives a NumPy array of axes. Pick one: axs[0].plot(...)."],
    ["savefig after show", "show() can clear the figure, so the file is blank. Save first."],
    ["tick labels first", "Call set_xticks before set_xticklabels. Labels belong to ticks."],
    ["style after the figure", "plt.style.use must come before plt.subplots()."],
    ["log of zero", "A log axis cannot show 0 or negative numbers."],
];
