# Portfolio

An interactive 3D portfolio with four sets: Drone Manager, Formula Student, a robot that estimates who is paying attention, and a tiny GhostNet.

```bash
npm install
npm run dev       # local server with live reload
npm run build     # type-check and build into dist/
npm run preview   # serve the build
```

Built with Vite, TypeScript and three.js. All 3D models are made in code, so there are no model files to load.

| To change | Edit |
|---|---|
| Page text, links, About | `index.html` |
| What the drone says | `NODES`, `INTRO` and `takeoff()` in `src/worlds/drone.ts` |
| Colours, fonts, layout | `src/style.css`, and `COLORS` in `src/main.ts` |
| One 3D set | its file in `src/worlds/` |
| The people: bodies, faces, clothes | `CAST` and `Person` in `src/people.ts` |
| The robot's scenarios and its attention rule | `SCENARIOS` and `perceive()` in `src/worlds/robot.ts` |
| Textures (paint, metal, denim, tarmac…) | `RECIPES` in `src/surfaces.ts` |
| Lights, floor, materials | `studio()`, `coat()` and friends in `src/kit.ts` |
| Reflections, glow, contact shading | `src/stage.ts` |
| Camera, bands, dragging, quality levels | `src/main.ts` |

`dist/` is a static site and can be hosted anywhere at the root of a domain.
