// react-native-webview resolves a TurboModule at import time, which throws in
// Jest ("getEnforcing" of undefined). Tests never need a real WebView, so any
// screen that imports it (chat PDF previews, Razorpay sheet, HTML views) gets
// a plain host element instead.
const React = require('react');

function WebView(props) {
  return React.createElement('WebView', props);
}
WebView.prototype = {};

module.exports = { __esModule: true, WebView, default: WebView };
