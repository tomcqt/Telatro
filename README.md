# Telatro

> Telatro is built with the help of [love.js](https://github.com/Davidobot/love.js), and would not be possible without the work of its contributors.

An open-source online port of [Balatro](https://www.playbalatro.com/), the viral card-based video game.

> **This is the only official repository.** This repository was marked as private for a while, and copies or forks made before then are out of date and not maintained by me, as well as containing the original Balatro source code which is why it was privated originally. Use this repository for getting the latest code, reporting issues, and sending PRs.

This version of Telatro (2.0.0 and newer) are based on a patch system where it does not contain any of Balatro's files or assets, only Telatro's changes as patches. In order to build the project you are required to own [the real game](https://www.playbalatro.com/).

## Building your own copy

1. Clone this branch and put your copy of Balatro in `balatro/` (details will be in [`balatro/README.md`](balatro/README.md) for how to get the correct files).
2. Run

```bash
pnpm i     # install all packages required
pnpm build # build the project
pnpm run   # run the patcher and convert to web
```

The build unpacks the game, applies the changes, and writes the result to `build/web/` with the launcher included.

The patches target Balatro 1.0.1o, newer versions may cause issues, so please report any in the Issues tab.

## Modding

Telatro loads [Lovely](https://github.com/ethangreen-dev/lovely-injector) mods. The browser runtime re-implements it in order to work with raw Lua rather than LuaJIT. Some mods may not have full support, so if any crashes occur please make an issue in the Telatro repository, rather than the original mod's issues.

### Unimplemented features

Due to running plain Lua 5.1 rather than LuaJIT, some functions of mods do not work and are not possible to be added to Telatro. These include:

- Mods that use the FFI or ship native libraries (`.dll`/`.so`).
  - `nativefs` is an exception to this, as there is an implementation built in to Telatro.
- `goto` is not translated when it is not used as `continue`. Any other `goto` should be reported on the Mods page and will fail to compile.
- Threading, `https` and other desktop-only LOVE2D modules should work as they do in the rest of the port.

Some patterns in mods may not work as Telatro's source differs from the original Balatro 1.0.1o source.
