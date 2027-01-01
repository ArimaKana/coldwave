// Older Toy WebViews can run WebGL 2 but lack the array copy methods used by
// primitive-geometry, and some of the APIs used when loading a save.
import 'core-js/modules/es.array.to-reversed.js'
import 'core-js/modules/es.array.to-sorted.js'
import 'core-js/modules/es.array.at.js'
import 'core-js/modules/es.object.has-own.js'
import 'core-js/modules/web.structured-clone.js'
import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import './daylight.css'
import './extraction.css'

createApp(App).mount('#app')
