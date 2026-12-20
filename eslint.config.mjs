export default [
  {
    files: ["www/**/*.js", "tests/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        window: "readonly",
        document: "readonly",
        navigator: "readonly",
        localStorage: "readonly",
        indexedDB: "readonly",
        location: "readonly",
        console: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        requestAnimationFrame: "readonly",
        getComputedStyle: "readonly",
        createImageBitmap: "readonly",
        FileReader: "readonly",
        Image: "readonly",
        Blob: "readonly",
        URL: "readonly",
        Response: "readonly",
        caches: "readonly",
        self: "readonly",
        fetch: "readonly",
        globalThis: "readonly",
        module: "readonly",
        require: "readonly",
        process: "readonly",
        __dirname: "readonly",
        global: "readonly"
      }
    },
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-empty": ["error", { "allowEmptyCatch": false }],
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "eqeqeq": ["warn", "smart"]
    }
  }
];
