# OpenAcademy

**[繁體中文](README.md) | [English](README.en.md)**

**Every Dawn Space, a real school.**

A Dawn Studio project — live at https://openacademy.dawnstudio.app

`/learn` is the first course, UNIX Basics: twelve commands, typed until you remember them. The learner engine, account sync and sign-in panel are the same files as [OpenLanguage](https://github.com/hectorchanht/openlanguage) (`learn/engine/`, copied byte for byte from a pin by `node scripts/engine.mjs sync`; never edit them here). Progress stays in the browser; signed in, it is one record with OpenLanguage. To add a card: change `learn/deck.js` and the list in `learn.html`, then run `node --test test/*.test.mjs`.

`/learn/metaphysics` is the second course: the question at the end of each [OpenMetaphysics](https://github.com/hectorchanht/openmetaphysics) lesson, asked again after a growing gap, with the learner's last answer beside the new one. Nobody marks an answer. The page reads https://openmetaphysics.dawnstudio.app/lessons.json live and stores no lesson here; `learn/halls.js` lists the fields it needs. Progress is saved under `openmetaphysics:<lesson id>` in the same record. `halls-contract.yml` reads the live file every day with the same reader and turns red when it drifts (`HALLS_LIVE=1 node --test test/halls.test.mjs`).

The front page counts visits and errors with [Dawn Analytics](https://github.com/hectorchanht/dawn-analytics) (PostHog, anonymous), says so, and has a switch to turn it off. The courses collect nothing.

Source of the live-initialized landing page; the page itself carries the project's END GOAL, ROADMAP and current STATUS.

Built in the open by one human + AI — Dawn Studio.
