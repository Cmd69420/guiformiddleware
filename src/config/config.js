import dotenv from 'dotenv';
dotenv.config();

export const config = {
  // Tally Configuration
  tally: {
    host: process.env.TALLY_HOST || 'localhost',
    port: process.env.TALLY_PORT || 9000,
    companyName: process.env.TALLY_COMPANY_NAME || '',
    username: process.env.TALLY_USERNAME || '',
    password: process.env.TALLY_PASSWORD || '',
    url: function() {
      return `http://${this.host}:${this.port}`;
    }
  },

  // Backend Configuration
  backend: {
    url: process.env.BACKEND_URL || 'https://geo-track-1.onrender.com',
    middlewareToken: process.env.MIDDLEWARE_TOKEN || 'tally-middleware-secret-key-12345',
    syncEndpoint: '/api/sync/tally-clients'
  },

  // Sync Configuration
  sync: {
    interval: process.env.SYNC_INTERVAL || '0 */6 * * *', // Every 6 hours
    batchSize: 50 // Process 50 clients at a time
  },

  // Geocoding Configuration
  geocoding: {
    enabled: process.env.ENABLE_GEOCODING === 'true',
    apiKey: process.env.GOOGLE_MAPS_API_KEY || '',
    provider: 'google' // 'google' or 'openstreetmap'
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info' // error, warn, info, debug
  }
};

export default config;