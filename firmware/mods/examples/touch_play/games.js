import { mazeApp } from 'touch-play-maze'
import { memoryApp } from 'touch-play-memory'
import { countApp, oddApp } from 'touch-play-quiz'

/**
 * Adds the games to the app list, which opens from the button at the top of the face screen.
 * @param {{register(definition: any): unknown}} miniApps - Registry of the host.
 */
export function registerGames(miniApps) {
  for (const app of [memoryApp, countApp, oddApp, mazeApp]) miniApps.register(app)
}
