// Production environment.
//
// In production we hit the Cloud Run proxy, so the API key never appears
// in the browser bundle. Leave this empty.
export const environment = {
  geminiApiKey: '',
  useProxy: true,
};
