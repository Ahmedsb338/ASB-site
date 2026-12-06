// Any native-only package (expo-*, @react-native-*) is replaced by an inert proxy in the layout harness.
module.exports = new Proxy(function () {}, { get: (_t, k) => (k === '__esModule' ? false : k === 'default' ? module.exports : (k === 'Accuracy' ? {} : () => undefined)), apply: () => undefined });
