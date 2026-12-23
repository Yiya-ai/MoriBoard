// Start every new session with Drawnix's less destructive, ink-only scope.
let objects = false;
export const eraseMode = () => objects;
export const setEraseMode = (value: boolean) => { objects = value; };
