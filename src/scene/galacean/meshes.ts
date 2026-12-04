import { Buffer, BufferBindFlag, BufferMesh, BufferUsage, ContentRestorer, Engine, EngineObject, IndexFormat, MeshTopology, VertexElement, VertexElementFormat } from '@galacean/engine-core'
import { Instances, Lines, Mesh } from '../model'

export class Restore<T extends EngineObject> extends ContentRestorer<T> {
  constructor(resource: T, private readonly upload: () => void) { super(resource) }
  restoreContent() { this.upload() }
}

const semantics: Record<string, string> = {
  position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', color: 'COLOR_0', bubblePhase: 'BUBBLE_PHASE',
}
const formats = [VertexElementFormat.Float, VertexElementFormat.Float, VertexElementFormat.Vector2, VertexElementFormat.Vector3, VertexElementFormat.Vector4]

export function uploadMesh(engine: Engine, node: Mesh) {
  const geometry = node.geometry
  const instances = node instanceof Instances ? node : null
  const mesh = new BufferMesh(engine, node.name)
  const elements: VertexElement[] = []
  const buffers: Buffer[] = []
  function buffer(data: ArrayBufferView, type: BufferBindFlag, dynamic = false) {
    const resource = new Buffer(engine, type, data, dynamic ? BufferUsage.Dynamic : BufferUsage.Static)
    engine.resourceManager.addContentRestorer(new Restore(resource, () => resource.setData(data)))
    buffers.push(resource)
    return resource
  }

  let binding = 0
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (!semantics[name] || !attribute.count) continue
    const format = attribute.normalized ? VertexElementFormat.NormalizedUByte4 : formats[attribute.itemSize]
    elements.push(new VertexElement(semantics[name], 0, format, binding))
    const stride = attribute.itemSize * attribute.array.BYTES_PER_ELEMENT
    mesh.setVertexBufferBinding(buffer(attribute.array, BufferBindFlag.VertexBuffer), stride, binding++)
  }
  const indices = geometry.index
  if (indices?.length) {
    const format = indices instanceof Uint32Array ? IndexFormat.UInt32 : indices instanceof Uint16Array ? IndexFormat.UInt16 : IndexFormat.UInt8
    mesh.setIndexBufferBinding(buffer(indices, BufferBindFlag.IndexBuffer), format)
  }
  const vertices = geometry.attributes.position?.count ?? 0
  const drawCount = indices?.length ?? vertices
  const subMesh = mesh.addSubMesh(0, instances?.count === 0 ? 0 : drawCount, node instanceof Lines ? MeshTopology.Lines : MeshTopology.Triangles)
  let update = () => {}
  if (instances?.matrices.length) {
    // Three affine rows, followed by optional per-instance color and flower-root position.
    const stride = 12 + (instances.colors ? 3 : 0) + (instances.roots ? 3 : 0)
    const capacity = instances.matrices.length / 16
    const data = new Float32Array(capacity * stride)
    for (let row = 0; row < 3; row++) {
      elements.push(new VertexElement('INSTANCE_ROW_' + row, row * 16, VertexElementFormat.Vector4, binding, 1))
    }
    if (instances.colors) elements.push(new VertexElement('INSTANCE_COLOR', 48, VertexElementFormat.Vector3, binding, 1))
    if (instances.roots) elements.push(new VertexElement('FLOWER_ROOT', (stride - 3) * 4, VertexElementFormat.Vector3, binding, 1))
    const pack = (count: number) => {
      for (let i = 0; i < count; i++) {
        const dest = i * stride
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 4; col++) data[dest + row * 4 + col] = instances.matrices[i * 16 + col * 4 + row]
        }
        for (let j = 0; j < 3; j++) {
          if (instances.colors) data[dest + 12 + j] = instances.colors[i * 3 + j]
          if (instances.roots) data[dest + stride - 3 + j] = instances.roots[i * 3 + j]
        }
      }
    }
    pack(instances.count)
    const transforms = buffer(data, BufferBindFlag.VertexBuffer, instances.dynamic)
    mesh.setVertexBufferBinding(transforms, stride * 4, binding)
    let version = instances.version
    mesh.instanceCount = instances.count
    update = () => {
      if (version !== instances.version) {
        version = instances.version
        pack(instances.count)
        if (instances.count) transforms.setData(data, 0, 0, instances.count * stride)
      }
      mesh.instanceCount = instances.count
      subMesh.count = instances.count ? drawCount : 0
    }
  }
  mesh.setVertexElements(elements)
  if (instances?.alwaysVisible) {
    mesh.bounds.min.set(-1000, -1000, -1000)
    mesh.bounds.max.set(1000, 1000, 1000)
  } else if (vertices && instances?.count !== 0) {
    if (instances && !instances.boundingBox) instances.updateBounds()
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    mesh.bounds.copyFrom(instances?.boundingBox ?? geometry.boundingBox!)
  } else {
    mesh.bounds.min.set(0, 0, 0)
    mesh.bounds.max.set(0, 0, 0)
  }
  return {
    mesh, update,
    dispose() {
      mesh.destroy()
      for (const resource of buffers) resource.destroy()
    },
  }
}
