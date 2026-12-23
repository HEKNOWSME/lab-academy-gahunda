# The labs

Every lab of [Full-Stack Labs](https://claudistack.vercel.app/learn/fullstack-labs) replaces one piece of this app. The
lesson explains it and lets you practise it in the page; here you put it into the real product.

```bash
pnpm lab              # the list, and what you have done
pnpm lab 14           # the checks of lab 14
pnpm lab 14 show      # what the worked solution changes
pnpm lab 14 take      # puts the worked solution in place, to go on with the next lab
pnpm lab done         # the checks of every lab you finished
```

## How to work on one

1. Look for the word *Prototype* or *Lab 14* in the files that `pnpm lab` names. That is where the piece goes.
2. Run `pnpm lab 14`. It is red. Read the first failing check: it is a sentence about what a user would notice, and the
   test under it shows an example.
3. Make that one green, then the next. Change how the code works as you like: the checks look at what it does.
4. Green? The lab is written down in `labs/done.json`. Commit that with your code, and GitHub runs the checks of all your
   finished labs at every push (*Actions*, *Labs*).

You can always run the app itself, before, during and after a lab: it works from the first minute, only not well.

## Good to know

- Labs 9 to 28 need the database: `pnpm db:up`. The checks use databases of their own and never touch what you booked.
- Labs 12 and 16 are migrations. Make the file with `pnpm --filter @gahunda/api exec prisma migrate dev --create-only --name my-rules`,
  write the SQL in it, and run `pnpm db:migrate`. The checks see it at once.
- After lab 15 the stored passwords have another form: run `pnpm db:seed` once, or nobody can sign in.
- Lab 22 plants bugs in a copy of `weekly.ts` and wants your tests to notice each of them.
- Lab 24 also looks at your live addresses, from `labs/live.json`: `{ "web": "https://…", "api": "https://…" }`.
- Labs 25 to 27 and 29 have no checks here: you hand in a design, a review and a product of your own.
- `take` writes over the files of that lab, so it asks you to commit first. Your version stays in the history:
  `git diff HEAD` shows the difference.
- The solutions are the tags `lab-01-done`, `lab-02-done` … of the template repository. Looking costs you the lab, and
  helps when you are stuck for an hour.
