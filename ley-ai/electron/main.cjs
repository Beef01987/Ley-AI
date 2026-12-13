const { app, BrowserWindow, net, protocol, shell } = require('electron')
const path = require('path')
const { pathToFileURL } = require('url')

const isDev = !app.isPackaged

// Register custom 'app://' scheme as standard & secure so Vite ES modules work in production
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
])

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#212121',
    title: 'LEY',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Open external links in the user's default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadURL('app://ley/index.html')
  }
}

app.whenReady().then(() => {
  if (!isDev) {
    const distDir = path.join(__dirname, '../dist')

    protocol.handle('app', (request) => {
      const url = new URL(request.url)
      let relativePath = decodeURIComponent(url.pathname)
      if (relativePath === '/' || relativePath === '') {
        relativePath = '/index.html'
      }

      const resolvedPath = path.normalize(path.join(distDir, relativePath))
      // Prevent directory traversal outside dist/
      if (!resolvedPath.startsWith(distDir)) {
        return new Response('Forbidden', { status: 403 })
      }

      return net.fetch(pathToFileURL(resolvedPath).toString())
    })
  }

  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})