import {defineConfig} from '@playwright/test'
export default defineConfig({testMatch:'**/studio.spec.ts',webServer:{command:'CHRONOS_LAB=1 npm start -- -H 127.0.0.1 -p 3141',url:'http://127.0.0.1:3141'},use:{baseURL:'http://127.0.0.1:3141'}})
