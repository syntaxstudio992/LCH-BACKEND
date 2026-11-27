const { ImageKit } = require('@imagekit/nodejs');
const env = require('./env');

const imagekitClient = new ImageKit({
  privateKey: env.IMAGEKIT_PRIVATE_KEY,
});

module.exports = {
  imagekitClient,
  publicKey: env.IMAGEKIT_PUBLIC_KEY,
  urlEndpoint: env.IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, ''),
};
