import { Component } from 'react'
import { Button } from './ui.jsx'

export default class RouteErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  render() {
    if (!this.state.failed) return this.props.children
    return <div className="panel space-y-3 p-6" role="alert">
      <h1 className="text-xl font-bold">This page could not load</h1>
      <p className="text-sm subtle">Reload the application or choose another page from the navigation menu.</p>
      <Button onClick={() => window.location.reload()}>Reload application</Button>
    </div>
  }
}
