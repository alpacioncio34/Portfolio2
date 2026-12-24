import { cook, type Dish } from './recipes';

addEventListener('message', ({ data: name }: MessageEvent<Dish>) => { const data = cook(name); postMessage({ name, data }, { transfer: [data.buffer] }); });
