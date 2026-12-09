// What the Data tab shows: the names that are ready in every mission. The numbers are made by build_data() in harness.ts.

export type DataInfo = { names: string; about: string; example: string };

export const DATA_INFO: DataInfo[] = [
    { names: "days, temps, rain", about: "A week: day numbers 1 to 7, temperatures and rain in mm (Python lists)", example: "days = [1, 2, 3, 4, 5, 6, 7]" },
    { names: "months, sales, costs", about: "Six months of a shop: names, items sold and what they cost (lists)", example: 'months = ["Jan", "Feb", ..., "Jun"]' },
    { names: "years, phones, tablets, laptops", about: "Six years (2018 to 2023) of sales of three devices (lists)", example: "years = [2018, 2019, ..., 2023]" },
    { names: "fruits, fruit_counts", about: "Five fruits on a stall and how many of each (lists)", example: 'fruits = ["Apple", "Banana", ...]' },
    { names: "scores", about: "150 exam marks between 0 and 100 (NumPy array)", example: "scores.mean()" },
    { names: "height, weight, age", about: "40 pupils: height in cm, weight in kg, age in years (NumPy arrays)", example: "height[:3]" },
    { names: "pets, pet_counts", about: "A class survey: four pets and how many pupils have each (lists)", example: 'pets = ["Dogs", "Cats", ...]' },
    { names: "marks, class_names", about: "A list of 3 arrays with the marks of 3 classes, and the 3 class names", example: "marks[0]" },
    { names: "trials, mean_time, spread", about: "Six trials: the mean time and the error to draw (lists)", example: "trials = [1, 2, 3, 4, 5, 6]" },
    { names: "hours, battery", about: "Nine hours, and the battery percent that is left (lists)", example: "hours = [0, 1, ..., 8]" },
    { names: "dates, price", about: "30 days of a share price. dates holds date objects (lists)", example: "dates[0]" },
    { names: "heat", about: "An 8 by 8 NumPy array of numbers between 0 and 10", example: "heat.shape" },
    { names: "xs, ys, Z", about: "Two lines of 40 numbers and a 40 by 40 array Z that is a smooth hill", example: "Z.shape" },
    { names: "df", about: "A pandas table with the columns year, phones, tablets and laptops (pandas missions only)", example: 'df["phones"]' },
];
