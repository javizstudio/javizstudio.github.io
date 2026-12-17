// The cheat sheet and the short explanations for error codes. Original wording.

export const RULES = [
    "Every value has exactly one owner.",
    "When the owner goes out of scope, the value is dropped.",
    "Assigning or passing a non-Copy value moves it. The old name is unusable.",
    "Many shared borrows (&T) at once, or exactly one mutable borrow (&mut T). Never both.",
    "A borrow lasts until its last use, not until the end of the block.",
    "A reference must never outlive the value it points to.",
] as const;

export const SYNTAX: { code: string; means: string }[] = [
    { code: "let s2 = s1;", means: "Move (String, Vec, Box ...) or copy (i32, bool, &T, Copy structs)." },
    { code: "let s2 = s1.clone();", means: "A real second value. Both names own something." },
    { code: "f(&s)", means: "Lend s to f for reading. The parameter is &String or &str." },
    { code: "f(&mut s)", means: "Lend s to f for changing. Needs `let mut s`. The parameter is &mut String." },
    { code: "&v[1..3]", means: "A slice: a borrow of part of a Vec or String." },
    { code: "fn f(&self)", means: "A method that only reads the struct." },
    { code: "fn f(&mut self)", means: "A method that changes the struct. The variable must be mut." },
    { code: "fn f(self)", means: "A method that takes the struct. It is moved." },
    { code: "fn f<'a>(x: &'a str) -> &'a str", means: "The result lives as long as x." },
    { code: "struct S<'a> { r: &'a str }", means: "A struct that holds a borrow. It cannot outlive it." },
    { code: "Box::new(v)", means: "One owner of a heap value. Use *b to reach inside." },
    { code: "Rc::clone(&a)", means: "Another owner of the same value. Read-only. Rc::strong_count(&a) counts them." },
];

export type ErrorHelp = { code: string; title: string; why: string; fix: string };

export const ERRORS: ErrorHelp[] = [
    { code: "E0382", title: "Use of a moved value", why: "The value was moved to another owner, and then you used the old name.", fix: "Borrow with &, clone it, or give it back from the function." },
    { code: "E0499", title: "Two mutable borrows", why: "A second &mut was made while the first one is still used later.", fix: "Finish with the first borrow before you start the second." },
    { code: "E0502", title: "Mutable and shared borrow together", why: "You borrowed for reading, then for changing, and the reader is still used afterwards.", fix: "Use the reader first, or copy the value out, or clone." },
    { code: "E0503", title: "Use of a mutably borrowed value", why: "You read a value while a &mut to it is still going to be used.", fix: "Use the value through the &mut, or end the borrow first." },
    { code: "E0505", title: "Move out while borrowed", why: "You moved a value while a reference to it is used later.", fix: "Use the reference first, or clone instead of moving." },
    { code: "E0506", title: "Assign while borrowed", why: "You changed a variable while a reference to it is used later.", fix: "Use the reference first, then assign." },
    { code: "E0597", title: "Does not live long enough", why: "A reference is used after the value it points to went out of scope.", fix: "Declare the value in an outer scope, or use the reference earlier." },
    { code: "E0716", title: "Temporary value dropped", why: "A temporary value ends at the end of the statement, but a reference to it is used later.", fix: "Store the value in a variable with let first." },
    { code: "E0515", title: "Returns a reference to a local", why: "The local value is dropped when the function ends.", fix: "Return the owned value (String), not a reference." },
    { code: "E0106", title: "Missing lifetime specifier", why: "Rust cannot tell which input a returned reference (or a struct field) borrows from.", fix: "Add a lifetime name like 'a to the inputs and the output, or to the struct." },
    { code: "E0261", title: "Undeclared lifetime", why: "You used a lifetime name that is not declared.", fix: "Declare it after the name: fn f<'a>(...)." },
    { code: "E0621", title: "Explicit lifetime required", why: "One parameter has no lifetime, but its value may flow into the result.", fix: "Give that parameter the same lifetime: y: &'a str." },
    { code: "E0384", title: "Assigned twice to an immutable variable", why: "Variables are read-only unless you write mut.", fix: "Write let mut x." },
    { code: "E0596", title: "Cannot borrow as mutable", why: "The variable is not mut, or the reference is a & (read-only) reference.", fix: "Write let mut, or take &mut T in the parameter." },
    { code: "E0594", title: "Cannot assign", why: "The place is not mut, or it is behind a & reference or an Rc.", fix: "Use mut / &mut self, or build a new value." },
    { code: "E0507", title: "Cannot move out of a borrow", why: "You tried to take ownership of something you only borrowed (behind &, in a Vec or in an Rc).", fix: "Borrow it with &, or clone it." },
    { code: "E0381", title: "Used before it was set", why: "The variable has no value yet.", fix: "Give it a value before you use it." },
    { code: "E0204", title: "Copy is not allowed here", why: "A struct is Copy only when every field is Copy.", fix: "Remove Copy and use Clone." },
    { code: "E0308", title: "Mismatched types", why: "The value has a different type than expected, for example String where &String is needed.", fix: "Add or remove &, or fix the type." },
    { code: "E0599", title: "No such method", why: "The type has no method with this name (for example clone on a struct without derive(Clone)).", fix: "Check the name, or derive the trait." },
    { code: "E0277", title: "Trait not implemented", why: "For example, a Vec cannot be printed with {}.", fix: "Use {:?} for debugging output." },
    { code: "E0425", title: "Unknown name", why: "No variable or function with that name is in scope.", fix: "Check the spelling and the scope." },
];

export const errorHelp = (code: string) => ERRORS.find((e) => e.code === code);

export const LIMITS = "This is a small model of Rust. It knows let, mut, String, Vec, Box, Rc, structs, impl, references, lifetimes, if, for and while. It has no closures, match, traits or RefCell. Real rustc is the final judge.";
