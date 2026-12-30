const path = require('path');
const MinimizerPlugin = require('minimizer-webpack-plugin');

module.exports = {
  target: 'node',
  mode: 'none',
  entry: './src/extension.ts',
  output: {
    path: path.resolve(__dirname, 'out'),
    filename: 'extension.js',
    libraryTarget: 'commonjs2'
  },
  externals: {
    vscode: 'commonjs vscode'
  },
  resolve: {
    extensions: ['.ts', '.js']
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'ts-loader'
          }
        ]
      }
    ]
  },
  optimization: {
    // Production builds minify the published bundle. Naming terser keeps a webpack
    // upgrade from choosing the minifier: the default differs between 5.x releases.
    minimizer: [
      new MinimizerPlugin({
        minify: MinimizerPlugin.terserMinify,
        minimizerOptions: { compress: { passes: 2 } }
      })
    ]
  },
  devtool: 'nosources-source-map',
  infrastructureLogging: {
    level: "log",
  },
};