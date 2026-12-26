# Profile and dashboard: where Earl wants the look to go

From Earl, 2026-12-26, with three pictures. This is the direction for both screens and wins over [the redesign contract](../../redesign/contract.md) where they differ.

## Earl's words

> Dont include the thesis just yet, make things presented neatly and cleanly. Do not blow me with semantics and technical details. The profile should be like how a profile of your character in a game looks like. A percentage bar that show the percentage of life lived as a human being. For example i am 22 and the common male adult life expectancy in the ph is 67-68 have a percentage bar that accurately show it. A profile picture, my nickname
>
> The dashboard ideally should look like this 3rd picture with an avatar and floating 3d components

## The pictures

They are other designers' work, kept here for direction only. Do not copy their artwork, names, logos or characters, and never move them into `public/` or `src/`. Their makers are not named in what Earl sent. Names and addresses in the second one are blurred.

| Picture | Take from it |
|---|---|
| [1. Profile card](refs/1-profile-card.jpg) | One tall card: a large photo that melts into the card, the name, one short line, two small numbers, one button |
| [2. Profile and edit profile](refs/2-profile-screens.jpg) (found through Dribbble) | Dark, softly lit screens. A plain edit screen: photo on top, then a few fields |
| [3. Dashboard](refs/3-dashboard.jpg) | The one to aim for: a full-body 3D avatar on the left with a few numbers under it, clean floating cards beside it, a dark background with a glow |

## Rules

1. **Neat, clean, few words.** No technical terms on screen. One line says what a card is for.
2. **No thesis** on the profile or the dashboard for now. It stays in Focus.
3. **Real data or an honest empty state.** No invented points, levels, money or wallet.
4. **Every card opens a real area.**
5. **Original artwork,** or a 3D model whose license allows it, with the license recorded beside it.
6. **MindCorpus is not a reference.**
7. **Phone first.** On a phone the avatar stands at the top and the cards follow; the desktop layout is not shrunk to fit.
8. It stays smooth on an iPhone, holds still under reduced motion, and opens offline. The 3D part loads after the first screen, and a still picture stands in without it.

## Profile

A character screen: photo, nickname, avatar, a few clear numbers and the life bar. Earl types in the photo, nickname and birthday; nobody guesses them, and none of them enters Git, a pull request or the build.

**Life bar.** The share of life lived: the time since the birthday, divided by the expected age. It moves by itself. The expected age starts at 67, life expectancy at birth for men in the Philippines in 2024 (World Bank, indicator SP.DYN.LE00.MA.IN), and Earl can change it. At 22 that is about 33%. The wording is light and looks ahead. Without a birthday it asks for one and shows no number.
