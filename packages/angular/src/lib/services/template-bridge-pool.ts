import {
  ApplicationRef,
  ComponentRef,
  EmbeddedViewRef,
  EnvironmentInjector,
  Injector,
  TemplateRef,
  Type,
  createComponent,
} from '@angular/core';

export const MAX_POOL_SIZE = 100;

export interface TemplateBridgePoolStats {
  pooledViews: number;
  overflowViews: number;
  activeViews: number;
  pooledComponents: number;
  overflowComponents: number;
  activeComponents: number;
}

interface PoolBucket<T> {
  free: T[];
  pooled: Set<T>;
  overflow: Set<T>;
  active: Set<T>;
}

function createBucket<T>(): PoolBucket<T> {
  return { free: [], pooled: new Set(), overflow: new Set(), active: new Set() };
}

function trackAcquired<T>(bucket: PoolBucket<T>, item: T, maxSize: number): void {
  if (bucket.pooled.size < maxSize) bucket.pooled.add(item);
  else bucket.overflow.add(item);
  bucket.active.add(item);
}

function sumBuckets<T>(buckets: Iterable<PoolBucket<T>>) {
  let pooled = 0;
  let overflow = 0;
  let active = 0;
  for (const b of buckets) {
    pooled += b.pooled.size;
    overflow += b.overflow.size;
    active += b.active.size;
  }
  return { pooled, overflow, active };
}

export class TemplateBridgePool {
  private readonly viewBuckets = new Map<TemplateRef<any>, PoolBucket<EmbeddedViewRef<any>>>();
  private readonly componentBuckets = new Map<Type<any>, PoolBucket<ComponentRef<any>>>();

  constructor(
    private readonly appRef: ApplicationRef,
    private readonly injector: Injector,
    private readonly envInjector: EnvironmentInjector,
    private readonly maxPoolSize: number = MAX_POOL_SIZE,
  ) {}

  acquireView<C>(templateRef: TemplateRef<C>, context: C): EmbeddedViewRef<C> {
    let bucket = this.viewBuckets.get(templateRef);
    if (!bucket) {
      bucket = createBucket();
      this.viewBuckets.set(templateRef, bucket);
    }

    const reused = bucket.free.pop() as EmbeddedViewRef<C> | undefined;
    if (reused) {
      this.appRef.attachView(reused);
      Object.assign(reused.context as Record<string, unknown>, context as Record<string, unknown>);
      reused.detectChanges();
      bucket.active.add(reused);
      return reused;
    }

    const viewRef = templateRef.createEmbeddedView(context);
    this.appRef.attachView(viewRef);
    viewRef.detectChanges();
    trackAcquired(bucket, viewRef, this.maxPoolSize);
    return viewRef;
  }

  releaseView<C>(templateRef: TemplateRef<C>, viewRef: EmbeddedViewRef<C>): void {
    const bucket = this.viewBuckets.get(templateRef);
    if (!bucket) {
      this.detachAndDestroyView(viewRef);
      return;
    }
    if (!bucket.active.delete(viewRef)) return;

    removeNodes(viewRef.rootNodes);
    this.appRef.detachView(viewRef);

    if (bucket.pooled.has(viewRef)) {
      bucket.free.push(viewRef);
      return;
    }
    bucket.overflow.delete(viewRef);
    if (!viewRef.destroyed) viewRef.destroy();
  }

  acquireComponent(componentType: Type<any>, hostElement: HTMLElement): ComponentRef<any> {
    let bucket = this.componentBuckets.get(componentType);
    if (!bucket) {
      bucket = createBucket();
      this.componentBuckets.set(componentType, bucket);
    }

    const reused = bucket.free.pop();
    if (reused) {
      this.appRef.attachView(reused.hostView);
      appendNodes(hostElement, (reused.hostView as EmbeddedViewRef<any>).rootNodes);
      bucket.active.add(reused);
      return reused;
    }

    // Omit hostElement so we never clobber the cell's existing DOM children.
    const componentRef = createComponent(componentType, {
      environmentInjector: this.envInjector,
      elementInjector: this.injector,
    });
    this.appRef.attachView(componentRef.hostView);
    appendNodes(hostElement, (componentRef.hostView as EmbeddedViewRef<any>).rootNodes);
    trackAcquired(bucket, componentRef, this.maxPoolSize);
    return componentRef;
  }

  releaseComponent(componentType: Type<any>, componentRef: ComponentRef<any>): void {
    const bucket = this.componentBuckets.get(componentType);
    if (!bucket) {
      this.detachAndDestroyComponent(componentRef);
      return;
    }
    if (!bucket.active.delete(componentRef)) return;

    removeNodes((componentRef.hostView as EmbeddedViewRef<any>).rootNodes);
    this.appRef.detachView(componentRef.hostView);

    if (bucket.pooled.has(componentRef)) {
      bucket.free.push(componentRef);
      return;
    }
    bucket.overflow.delete(componentRef);
    componentRef.destroy();
  }

  getStats(): TemplateBridgePoolStats {
    const v = sumBuckets(this.viewBuckets.values());
    const c = sumBuckets(this.componentBuckets.values());
    return {
      pooledViews: v.pooled,
      overflowViews: v.overflow,
      activeViews: v.active,
      pooledComponents: c.pooled,
      overflowComponents: c.overflow,
      activeComponents: c.active,
    };
  }

  destroyAll(): void {
    for (const b of this.viewBuckets.values()) {
      for (const v of b.pooled) this.detachAndDestroyView(v);
      for (const v of b.overflow) this.detachAndDestroyView(v);
    }
    this.viewBuckets.clear();

    for (const b of this.componentBuckets.values()) {
      for (const c of b.pooled) this.detachAndDestroyComponent(c);
      for (const c of b.overflow) this.detachAndDestroyComponent(c);
    }
    this.componentBuckets.clear();
  }

  private detachAndDestroyView(viewRef: EmbeddedViewRef<any>): void {
    removeNodes(viewRef.rootNodes);
    try { this.appRef.detachView(viewRef); } catch { /* already detached */ }
    if (!viewRef.destroyed) viewRef.destroy();
  }

  private detachAndDestroyComponent(componentRef: ComponentRef<any>): void {
    const hostView = componentRef.hostView as EmbeddedViewRef<any>;
    removeNodes(hostView.rootNodes);
    try { this.appRef.detachView(hostView); } catch { /* already detached */ }
    componentRef.destroy();
  }
}

export function appendNodes(target: HTMLElement, nodes: ReadonlyArray<any>): void {
  for (const node of nodes) target.appendChild(node);
}

function removeNodes(nodes: ReadonlyArray<any>): void {
  for (const node of nodes) node?.remove?.();
}
