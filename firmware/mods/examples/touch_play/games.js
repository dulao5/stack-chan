import { createDrawApp } from 'touch-play-draw'
import { mazeApp } from 'touch-play-maze'
import { memoryApp } from 'touch-play-memory'

/**
 * Adds the games to the app list, which opens from the button at the top of the face screen.
 * @param {{register(definition: any): unknown}} miniApps - Registry of the host.
 * @param {object} [magic] - Listening and drawing for the wand of the drawing game.
 */
export function registerGames(miniApps, magic) {
  for (const app of [memoryApp, createDrawApp(magic), mazeApp]) miniApps.register(app)
}
