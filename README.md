# usage-meter

A Claude Code mod that shows your Claude usage as a row of chips above the prompt:

`Weekly ▬ 14% 2d 23h` · `5-hour ▬ 6% 3h 23m` · `⚡ ~82 token/s` · `Context 14%`

- Weekly and 5-hour plan limits, with a countdown to each reset (updated every minute)
- Output speed of the last model response, in tokens per second
- Context window use
- Bars turn to the warning color at 70% and the error color at 90%; a toast appears the first time a limit passes 90%
- Labels shorten, then drop away, as the window gets narrower
- A short version also shows in the status line

## Install

At the prompt of a terminal session:

```
/plugin install usage-meter --marketplace fikrimastor-afed/usage-meter
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```bash
claude plugin install usage-meter --marketplace fikrimastor-afed/usage-meter
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `fikrimastor-afed/usage-meter`, then Add plugin.
