import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Field, Select } from '../src/components/ui.jsx'

it('links a field label to its control and announces its validation error', () => {
  const html = renderToStaticMarkup(<Field label="Destination" required error="Choose a destination.">
    <Select id="destination" aria-describedby="existing-help" value="" onChange={() => {}} options={[]}/>
  </Field>)
  const errorId = html.match(/<p id="([^"]+)" role="alert"/)?.[1]
  expect(errorId).toBeTruthy()
  expect(html).toContain('<label class="label" for="destination">')
  expect(html).toContain('id="destination" aria-describedby="existing-help ' + errorId + '"')
  expect(html).toContain('aria-required="true"')
  expect(html).toContain('aria-invalid="true"')
})

it('generates distinct label bindings for fields without explicit ids', () => {
  const html = renderToStaticMarkup(<><Field label="Product name"><input/></Field><Field label="SKU"><input/></Field></>)
  const labels = [...html.matchAll(/for="([^"]+)"/g)].map(match => match[1])
  expect(new Set(labels).size).toBe(2)
  for (const id of labels) expect(html).toContain('<input id="' + id + '"')
  expect(html).not.toContain('aria-invalid')
})
