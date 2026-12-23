// Always launch a separate service and room directory for this suite.
process.env.MORI_BUILT = '1'
const { default: config } = await import('./playwright.config')
export default config
