/* =====================================================================
 * explain.js — turns compiler and runtime errors into plain English.
 * ---------------------------------------------------------------------
 * Compilers write for experts. Each rule below matches a common message
 * and says, in beginner terms: WHAT happened, WHY it usually happens, and
 * HOW to fix it. The original message is always shown too, because
 * learning to read it is part of the skill.
 * Rules are tried in order; the first match wins. $1, $2 … in the text
 * are filled from the regular expression's groups.
 * ===================================================================== */
(function () {
  const R = (re, what, fix) => ({ re, what, fix });

  // ---------- C and C++ (Clang) ----------
  const CLANG = [
    R(/cannot use '(try|throw)' with exceptions disabled/, "This copy of the site loads the C++ compiler from a public CDN, and that build has no runtime for C++ exceptions, so `$1` can't be compiled here. Your code is probably fine.", 'Run it in the downloadable version of this site (or any desktop compiler such as g++), where try/throw/catch work. Lessons that need exceptions say so.'),
    R(/expected ';' (after|at end of) (.*)/, "A statement is missing its semicolon. In C and C++ most statements end with `;` — it tells the compiler where one instruction stops and the next begins.", 'Add `;` at the end of the line the caret points to. If the caret is at the start of a line, the missing `;` is usually at the end of the line ABOVE.'),
    R(/expected ';'/, 'The compiler expected a `;` here. The real mistake is often just before this point.', 'Look at the end of this line and the line above for a missing `;` or an unclosed bracket.'),
    R(/use of undeclared identifier '(.+?)'/, "You used the name `$1`, but at this point the compiler has never seen it declared. In C/C++ every variable and function must be declared before it is used.", 'Check the spelling and capitalisation of `$1`. If it is a variable, declare it first (e.g. `int $1 = 0;`). If it is a library function, include its header (`printf` needs `<stdio.h>`, `cout` needs `<iostream>` and `std::` or `using namespace std;`). If it is declared inside another `{ }` block, it does not exist outside that block.'),
    R(/call to undeclared (?:library )?function '(.+?)'/, "You called `$1` before the compiler saw any declaration of it. C requires a declaration (a prototype or the header) before the call.", "Include the header that declares `$1` (for example `<string.h>` for strlen/strcmp, `<stdlib.h>` for malloc/free, `<math.h>` for sqrt/pow), or move your own function above `main`, or put a prototype such as `int $1(int);` near the top."),
    R(/implicit declaration of function '(.+?)'/, "`$1` was called without being declared first.", "Include the right header or add a prototype for `$1` above the place you call it."),
    R(/unknown type name '(.+?)'/, "`$1` is used as a type, but no type with that name exists here.", "Check spelling. `string`/`vector` need `#include <string>`/`<vector>` and `std::` (or `using namespace std;`). In C, `bool` needs `<stdbool.h>` and a struct must be written `struct $1` unless you used `typedef`."),
    R(/no member named '(.+?)' in '(.+?)'/, "`$2` has no member called `$1`.", "Check the spelling of `$1` and the class/struct definition. For a pointer, use `->` instead of `.`."),
    R(/member reference type '(.+?)' is a pointer; did you mean to use '->'/, "You used `.` on a pointer. `.` is for objects; `->` is for pointers to objects (`p->x` means `(*p).x`).", 'Replace `.` with `->` here.'),
    R(/member reference type '(.+?)' is not a pointer/, "You used `->` on something that is not a pointer.", 'Use `.` for a plain object or reference.'),
    R(/expected '\}'/, "A `{` was opened but never closed. Every `{` needs a matching `}`.", 'Count your braces. The editor auto-indents: a line that looks wrongly indented is usually where a brace went missing.'),
    R(/extraneous closing brace|expected external declaration/, "There is an extra `}` or code outside any function.", 'Remove the extra `}` or move the code inside a function such as `main`.'),
    R(/expected expression/, 'The compiler expected a value or expression here (like `x`, `5`, `a + b`) but found something else.', 'Look for a stray symbol, a missing operand (`x = ;`), or a missing closing bracket on this line.'),
    R(/expected '\)'/, 'A `(` was opened and not closed.', 'Match every `(` with `)` on this line.'),
    R(/expected '\('/, 'Keywords like `if`, `while`, `for` and `switch` need their condition in parentheses.', 'Write it like `if (x > 0)`.'),
    R(/redefinition of '(.+?)'/, "`$1` is defined twice in the same scope.", "Rename one of them, or remove the second definition. To change an existing variable, assign without the type: `$1 = …;`."),
    R(/conflicting types for '(.+?)'/, "`$1` was declared twice with different types (often a prototype that doesn't match the definition).", 'Make the prototype and the function definition match exactly.'),
    R(/incompatible pointer to integer conversion/, 'A pointer (an address) is being stored where a number is expected.', 'Did you forget `*` to read the value at the address, or use `"x"` (a string) where `\'x\'` (a char) was meant?'),
    R(/incompatible integer to pointer conversion/, 'A plain number is used where a pointer (an address) is expected.', 'Pass the address with `&` (e.g. `scanf("%d", &x)`), or check the function’s parameter types.'),
    R(/format specifies type '(.+?)' but the argument has type '(.+?)'/, "The `%` code in your printf/scanf format says `$1`, but the value you passed is `$2`. printf trusts the format string, so a mismatch prints garbage.", 'Use `%d` for int, `%ld` for long, `%lld` for long long, `%f` for double in printf (`%lf` in scanf), `%c` for char, `%s` for strings, `%zu` for size_t. In scanf pass addresses: `&x`.'),
    R(/more '%' conversions than data arguments/, 'The format string has more `%` placeholders than values passed.', 'Pass one value per placeholder, in order.'),
    R(/data argument not used by format string/, 'You passed more values than the format string has `%` placeholders.', 'Add a placeholder or remove the extra argument.'),
    R(/variable '(.+?)' is uninitialized when used here|variable '(.+?)' may be uninitialized/, "`$1$2` is read before it has been given a value. In C/C++ a local variable starts with whatever garbage was in that memory.", 'Give it a value when you declare it, e.g. `int $1$2 = 0;`.'),
    R(/unused variable '(.+?)'/, "`$1` is declared but never used. This is only a warning — the program still runs.", 'Remove it if it is left over, or check whether you meant to use it somewhere.'),
    R(/using the result of an assignment as a condition/, '`=` is assignment, `==` is comparison. `if (x = 5)` sets x to 5 and is always true.', 'Use `==` to compare.'),
    R(/non-void function does not return a value in all control paths|non-void function does not return a value/, 'This function promises to return a value, but some path reaches the end without a `return`.', 'Add a `return` at the end (and on every branch).'),
    R(/control reaches end of non-void function/, 'A function that should return a value can reach its end without `return`.', 'Make sure every path ends in `return …;`.'),
    R(/array subscript is not an integer/, 'Array indexes must be whole numbers.', 'Use an `int` (or cast: `a[(int)x]`).'),
    R(/array index (\d+) is past the end of the array/, 'Index $1 is outside the array. An array of size N has indexes 0 to N-1.', 'Check loop bounds: use `i < n`, not `i <= n`.'),
    R(/no matching function for call to '(.+?)'/, "No version of `$1` accepts the arguments you passed.", 'Read the notes below the error: they list the candidates and why each did not fit (wrong number or types of arguments).'),
    R(/no matching constructor for initialization of '(.+?)'/, "None of `$1`'s constructors accepts these arguments.", "Add a constructor with these parameters, or pass arguments that match an existing one. If you wrote any constructor, the default (no-argument) one is no longer generated automatically."),
    R(/no viable overloaded '(.+?)'/, "The operator `$1` is not defined for these types.", 'Overload the operator for your class, or convert the operands.'),
    R(/invalid operands to binary expression \('(.+?)' and '(.+?)'\)/, "You applied an operator to `$1` and `$2`, which does not support it.", "For a class, define the operator (e.g. `operator+`, or `operator<<` to print with cout). For strings in C, use functions such as `strcmp`/`strcat` instead of `==`/`+`."),
    R(/'(.+?)' is a private member of '(.+?)'/, "`$1` is private in `$2`: only `$2`'s own member functions (and friends) may use it. That is encapsulation at work.", 'Use a public member function (a getter/setter), or make the caller a member or friend.'),
    R(/'(.+?)' is a protected member of '(.+?)'/, "`$1` is protected in `$2`: only `$2` and classes derived from it may use it.", 'Access it from inside a derived class member function, or through a public function.'),
    R(/allocating an object of abstract class type '(.+?)'/, "`$1` has at least one pure virtual function (`= 0`), so it is abstract and you can't create objects of it.", 'Create an object of a derived class that overrides every pure virtual function, and use a `$1*` or `$1&` to refer to it.'),
    R(/only virtual member functions can be marked 'override'|marked 'override' but does not override/, "`override` says this function replaces a virtual function from the base class — but none matches.", 'Make the signature (name, parameters, const) exactly match the base class virtual function.'),
    R(/cannot assign to variable '(.+?)' with const-qualified type/, "`$1` is `const`, so it can't be changed after it is created.", 'Remove `const` if it must change, or use a different variable.'),
    R(/read-only variable is not assignable|cannot assign to return value/, 'You are assigning to something that cannot be changed (a const object or a temporary value).', 'Check for `const` on the variable or member function.'),
    R(/'this' argument to member function '(.+?)' has type '(.+?)', but function is not marked const/, "`$1` is called on a const object, but `$1` isn't marked `const`.", 'Add `const` after the parameter list: `int $1() const { … }` if it doesn’t modify the object.'),
    R(/excess elements in (array|scalar) initializer/, 'More values were given than the array/variable can hold.', 'Increase the size or remove values.'),
    R(/subscripted value is not an array, pointer, or vector/, 'You used `[ ]` on something that is not an array, pointer or vector.', 'Check the variable’s type.'),
    R(/indirection requires pointer operand/, 'You used `*` to dereference something that is not a pointer.', 'Only pointers can be dereferenced; remove `*` or declare the variable as a pointer.'),
    R(/'(.+?)' file not found/, "The header `$1` doesn't exist in this compiler’s library.", 'Check the name. `conio.h` and `windows.h` are Turbo C/Windows-only and not standard. `<bits/stdc++.h>` is supported here.'),
    R(/missing terminating (.) character/, 'A string or character literal was opened with $1 but not closed.', 'Close it on the same line.'),
    R(/undefined symbol: (.+)/, "Linker error: `$1` was declared (so the compiler was happy) but its body was never written, so the linker can't find the code to call.", 'Write the function body, check the spelling matches the declaration, and for class members define them as `ClassName::$1`.'),
    R(/(.+) is deprecated/, 'This still works, but has been replaced by something safer or newer.', 'Optional: switch to the suggested alternative.'),
    R(/'main' must return 'int'/, '`main` must be declared `int main()` in standard C and C++ (`void main` is a Turbo C habit).', 'Write `int main()` and `return 0;` at the end.'),
    R(/comparison of integers of different signs/, 'Comparing a signed number with an unsigned one (like `v.size()`). A negative int becomes a huge unsigned number, giving surprising results.', 'Use `size_t i` for loop counters over `.size()`, or cast: `(int)v.size()`.'),
    R(/expected unqualified-id/, 'Something appears where a name was expected — often a keyword used as a name, or a stray `;`/`}`.', 'Look at the code just before the caret.')
  ];

  // ---------- Python ----------
  const PY = [
    R(/IndentationError: expected an indented block/, 'After a line ending in `:` (if, for, def, class …) Python expects the next line to be indented. Indentation IS the block in Python (C uses `{ }`).', 'Indent the body by 4 spaces, or put `pass` if it is intentionally empty.'),
    R(/IndentationError: unexpected indent/, 'This line is indented more than Python expects, so it looks like a block where none was opened.', 'Line it up with the code around it.'),
    R(/IndentationError: unindent does not match/, "This line's indentation doesn't line up with any outer block.", 'Use 4 spaces per level consistently (don’t mix tabs and spaces).'),
    R(/SyntaxError: expected ':'/, 'Lines that start a block (`if`, `elif`, `else`, `for`, `while`, `def`, `class`, `try`) must end with `:`.', 'Add `:` at the end of that line.'),
    R(/SyntaxError: invalid syntax\. Perhaps you forgot a comma/, 'Two values are next to each other without an operator or comma.', 'Add the missing comma or operator.'),
    R(/SyntaxError: '\(' was never closed|SyntaxError: unexpected EOF/, 'A bracket was opened and never closed.', 'Count `(`, `[` and `{` on the reported line and above.'),
    R(/SyntaxError: invalid syntax\. Maybe you meant '==' or ':='/, '`=` assigns; `==` compares.', 'Use `==` inside conditions.'),
    R(/SyntaxError/, "Python could not understand this line's grammar, so nothing ran.", 'Look at the reported line and the one above for missing `:`, brackets or quotes.'),
    R(/NameError: name '(.+?)' is not defined/, "`$1` is used before it was assigned or defined (or it is misspelt — Python is case-sensitive).", "Assign it first (e.g. `$1 = 0`), define the function above where you call it, or fix the spelling."),
    R(/TypeError: can only concatenate str \(not "(.+?)"\) to str/, "You joined text with a `$1` using `+`. Python won't guess whether you want text or maths.", 'Convert explicitly: `"Total: " + str(x)`, or use an f-string: `f"Total: {x}"`.'),
    R(/TypeError: unsupported operand type\(s\) for (.+?): '(.+?)' and '(.+?)'/, "The operator `$1` doesn't work between `$2` and `$3`.", 'input() always returns a str — convert with int() or float() before doing maths.'),
    R(/TypeError: '(.+?)' object is not subscriptable/, "You used `[ ]` on a `$1`, which doesn't support indexing.", 'Check what the variable actually holds (print it, or print(type(x))).'),
    R(/TypeError: '(.+?)' object is not callable/, "You put `( )` after a `$1` value as if it were a function.", 'Often a variable has the same name as a function (e.g. `list = [...]` then `list(...)`). Rename the variable.'),
    R(/TypeError: (.+?)\(\) missing (\d+) required positional argument/, "`$1` was called with too few arguments.", 'Pass every parameter the function defines (for methods, `self` is passed automatically).'),
    R(/TypeError: (.+?)\(\) takes (\d+) positional arguments? but (\d+) (?:was|were) given/, "`$1` accepts $2 argument(s) but got $3.", "For a method, did you forget `self` as the first parameter in the def?"),
    R(/ValueError: invalid literal for int\(\) with base 10: '(.*?)'/, "int() was given `'$1'`, which isn't a whole number.", "If you read a whole line with several numbers, split it first: `a, b = map(int, input().split())`."),
    R(/IndexError: (list|string|tuple) index out of range/, 'You asked for a position that does not exist. Indexes go from 0 to len-1.', 'Check loop bounds (`range(len(a))`) and empty lists.'),
    R(/KeyError: (.+)/, "The dictionary has no key $1.", 'Use `d.get(key, default)` or check `if key in d:` first.'),
    R(/AttributeError: '(.+?)' object has no attribute '(.+?)'/, "Values of type `$1` don't have `$2`.", 'Check spelling, or the type: maybe the variable holds something other than you think (e.g. None).'),
    R(/ZeroDivisionError/, 'Division by zero.', 'Check the divisor before dividing.'),
    R(/RecursionError/, 'A function called itself too many times (over ~1000 levels). Usually the base case is missing or never reached.', 'Make sure each recursive call moves towards the base case.'),
    R(/EOFError/, 'input() was called but there is no more input.', 'Add input in the Input box, or read exactly as many lines as the problem gives.'),
    R(/UnboundLocalError: .*'(.+?)'/, "`$1` is assigned inside this function, so Python treats it as local — but it's read before that assignment.", 'Pass it as a parameter, or declare `global $1` (better: return values instead of using globals).'),
    R(/ModuleNotFoundError: No module named '(.+?)'/, "`$1` isn't part of the standard library available here.", 'This course uses only the standard library.')
  ];

  // ---------- JavaScript / TypeScript at runtime ----------
  const JS = [
    R(/(\w+) is not defined/, "`$1` is used but was never declared (or is misspelt — names are case-sensitive).", 'Declare it with `let` or `const` before use.'),
    R(/Cannot access '(.+?)' before initialization/, "`$1` is declared with let/const further down. Those can't be used before their declaration line (the 'temporal dead zone').", 'Move the declaration above the first use.'),
    R(/Cannot read properties of (undefined|null) \(reading '(.+?)'\)/, "You read `.$2` from a value that is `$1`.", 'Find out why the value is $1: a missing return, a wrong index, or a property name typo. `?.` (optional chaining) can guard it.'),
    R(/(.+?) is not a function/, '`$1` was called with ( ), but its value is not a function.', 'Check the spelling, and that the method exists on this type (e.g. arrays have .map, objects do not).'),
    R(/Assignment to constant variable/, 'A `const` variable was reassigned.', 'Use `let` if it must change.'),
    R(/Unexpected token|Unexpected end of input|missing \) after/, 'The code is not valid JavaScript grammar here — nothing ran.', 'Look for unbalanced brackets, a missing comma, or a stray character on this line.'),
    R(/Maximum call stack size exceeded/, 'Too many nested function calls — almost always infinite recursion.', 'Check the base case of your recursive function.'),
    R(/Invalid array length/, 'An array was created with a negative or huge length.', 'Check the number passed to `new Array(n)`.')
  ];

  // ---------- TypeScript type errors: by error code ----------
  const TS = {
    2322: ['The value you assign has a different type from what the variable/property was declared to hold.', 'Change the value, or the declared type (a union like `number | string` allows both).'],
    2345: ['An argument has the wrong type for this parameter.', 'Convert the argument (e.g. Number(s)) or change the parameter type.'],
    2304: ['This name is not declared anywhere.', 'Declare it, or fix the spelling.'],
    2339: ['This property does not exist on the type.', 'Add it to the interface/type, or check spelling.'],
    2554: ['Wrong number of arguments.', 'Pass exactly the parameters the function declares (optional ones are marked `?`).'],
    2531: ['This value might be null.', 'Check it first (`if (x !== null)`) or give a default (`x ?? 0`).'],
    18047: ['This value might be null.', 'Check it first (`if (x !== null)`) or give a default (`x ?? 0`).'],
    2532: ['This value might be undefined.', 'Check it first, or use `?.` / `??`.'],
    18048: ['This value might be undefined.', 'Check it first, or use `?.` / `??`.'],
    7006: ["A parameter has no type, so TypeScript would treat it as `any` (strict mode forbids that).", 'Annotate it: `(x: number) => …`.'],
    2741: ['An object is missing a required property of its type.', 'Add the property, or make it optional with `?` in the type.'],
    2367: ["This comparison can never be true because the types don't overlap.", 'Check what you are comparing.'],
    2366: ['The function promises a return type but some path doesn’t return.', 'Return a value on every path.'],
    2588: ['A `const` cannot be reassigned.', 'Use `let`.'],
    2551: ['This property does not exist — the message suggests a similar name.', 'Use the suggested spelling.']
  };

  function fill(t, m) { return t.replace(/\$(\d)/g, (_, i) => m[+i] || ''); }
  function apply(list, msg) {
    for (const r of list) { const m = msg.match(r.re); if (m) return { what: fill(r.what, m), fix: fill(r.fix, m) }; }
    return null;
  }

  GW.explainDiag = function (lang, d) {
    if (lang === 'ts' && d.code && TS[d.code]) return { what: TS[d.code][0], fix: TS[d.code][1] };
    if (lang === 'c' || lang === 'cpp') return apply(CLANG, d.message);
    if (lang === 'python') return apply(PY, d.message);
    return apply(JS, d.message);
  };

  // Runtime failures: traps (C/C++), exceptions (Python/JS), time-outs.
  GW.explainRuntime = function (lang, res) {
    if (res.timedOut) return { title: 'Time limit exceeded', what: 'The program was still running when the time limit was reached, so it was stopped.', fix: "Most often a loop whose condition never becomes false (check what changes each iteration), or code that waits for input that doesn't exist. If the logic is correct, the algorithm may be too slow for the input size: look for a nested loop you can avoid." };
    if (res.outputLimit) return { title: 'Too much output', what: 'The program printed more than 1 MB.', fix: 'Usually a print statement inside an endless loop.' };
    const e = res.error; if (!e) return null;
    if (e.kind === 'trap') {
      const fn = (e.stack.match(/at (?!wasm-function)([A-Za-z_][\w:~<>]*)\s*\(wasm/) || [])[1];
      const where = fn && fn !== '_start' && fn !== '__original_main' ? ` The crash happened inside \`${fn.replace(/^_Z\w*/, 'a C++ function')}\`.` : '';
      if (/uncaught C\+\+ exception/.test(e.message)) return { title: 'Runtime error: uncaught exception', what: 'Your program used `throw`, and no `try { … } catch (…) { … }` block caught it, so the program was terminated (on a PC you would see "terminate called after throwing an instance of …").', fix: 'Wrap the code that can throw in `try` and add a `catch` for that exception type (or `catch (const std::exception& e)` to catch the standard ones and print `e.what()`). Library calls can throw too: `vector::at` throws `out_of_range`, `stoi` throws `invalid_argument`.' };
      if (/unreachable/.test(e.message)) return { title: 'Runtime error: undefined behaviour stopped', what: 'A safety check inserted by the compiler failed, so the program was stopped at that point.' + where + ' The usual causes are: reading or writing past the end of an array, using a NULL pointer, signed integer overflow (a result too big for `int`), division by zero, or a non-void function that ended without `return`. An uncaught C++ exception and abort() also end here.', fix: 'Print values just before the suspicious line to see what they are. Check loop bounds (`i < n`), pointers before `*p`, use `long long` for large sums/products, and make sure every path returns a value.' };
      if (/call stack|stack overflow|too much recursion/i.test(e.message)) return { title: 'Runtime error: stack overflow', what: 'Function calls went too deep, almost always because a recursive function never reaches its base case.' + where, fix: 'Check the base case, and that every recursive call moves towards it (e.g. n-1, not n).' };
      if (/out of bounds/.test(e.message)) return { title: 'Runtime error: invalid memory access', what: 'The program read or wrote memory outside what it owns (like a segmentation fault on a PC).' + where + ' Common causes: a wild or freed pointer, an array index far out of range, or very deep recursion.', fix: 'Check pointers and indexes in that function. After `free(p)`, set `p = NULL` and do not use it again.' };
      if (/divide by zero|integer overflow/.test(e.message)) return { title: 'Runtime error: arithmetic', what: 'Integer division by zero (or INT_MIN / -1).' + where, fix: 'Check divisors before dividing.' };
      return { title: 'Runtime error', what: e.message + where, fix: 'Add prints before the crash to narrow down the line.' };
    }
    if (e.kind === 'python') {
      const last = e.message.trim().split('\n').pop();
      const line = [...e.message.matchAll(/File "main\.py", line (\d+)/g)].pop();
      const x = apply(PY, last) || { what: last, fix: 'Read the last line of the traceback: it names the error type and the cause. The lines above show where it happened.' };
      return { title: last.split(':')[0], what: x.what, fix: x.fix, line: line ? +line[1] : 0, raw: e.message };
    }
    if (e.kind === 'js') {
      const line = (e.stack.match(/main\.js:(\d+)/) || [])[1];
      const x = apply(JS, e.message) || { what: e.message, fix: 'Read the message and check the line it points to.' };
      return { title: e.name || 'Error', what: x.what, fix: x.fix, line: line ? +line : 0, raw: e.name + ': ' + e.message };
    }
    if (e.kind === 'load') return { title: 'Could not start', what: e.message, fix: 'Check your connection the first time a language is used (its runtime is downloaded once), then reload.' };
    return null;
  };

  // Non-zero exit code without a crash.
  GW.explainExit = code => code ? `The program ended with exit code ${code}. By convention 0 means success; your code (or a library) asked to exit with ${code}.` : '';
})();
