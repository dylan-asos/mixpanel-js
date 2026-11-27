import { expect } from 'chai';
import path from 'path';
import sinon from 'sinon';

import jsdomSetup from './jsdom-setup';

const TOKEN = `traceparent-token`;
const SRC_DIR = path.resolve(__dirname, `../../src`);
const TRACEPARENT_FORMAT = /^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/;

describe(`traceparent on tracking requests`, function() {
  let mixpanel, requestHeaders;

  afterEach(function() {
    sinon.restore();
  });

  jsdomSetup({
    beforeCallback: () => {
      Object.keys(require.cache)
        .filter(modulePath => modulePath.startsWith(SRC_DIR))
        .forEach(modulePath => delete require.cache[modulePath]);
      const {init_as_module} = require(`../../src/mixpanel-core`);
      const {loadNoop} = require(`../../src/loaders/bundle-loaders`);
      mixpanel = init_as_module(loadNoop);

      requestHeaders = [];
      sinon.stub(window.XMLHttpRequest.prototype, `setRequestHeader`).callsFake((name, value) => {
        requestHeaders.push({name, value});
      });
      sinon.stub(window.XMLHttpRequest.prototype, `send`);
    },
  });

  function initInstance(config) {
    return mixpanel.init(TOKEN, Object.assign({
      batch_requests: false,
      api_transport: `XHR`,
    }, config), `traceparent_instance`);
  }

  function traceparentValues() {
    return requestHeaders
      .filter(header => header.name.toLowerCase() === `traceparent`)
      .map(header => header.value);
  }

  it(`sends a traceparent header with track requests`, function() {
    initInstance().track(`event`);

    const values = traceparentValues();
    expect(values).to.have.length(1);
    expect(values[0]).to.match(TRACEPARENT_FORMAT);
  });

  it(`sends a traceparent header with people requests`, function() {
    const instance = initInstance();
    instance.identify(`user-1`);
    requestHeaders.length = 0;
    instance.people.set({plan: `pro`});

    expect(traceparentValues()[0]).to.match(TRACEPARENT_FORMAT);
  });

  it(`uses a different trace for each request`, function() {
    const instance = initInstance();
    instance.track(`first`);
    instance.track(`second`);

    const values = traceparentValues();
    expect(values).to.have.length(2);
    expect(values[0]).to.not.equal(values[1]);
  });

  it(`keeps a traceparent supplied through xhr_headers`, function() {
    const suppliedTraceparent = `00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01`;
    initInstance({xhr_headers: {Traceparent: suppliedTraceparent}}).track(`event`);

    expect(traceparentValues()).to.deep.equal([suppliedTraceparent]);
  });

  it(`does not add the header to the configured xhr_headers`, function() {
    const configuredHeaders = {'x-custom': `1`};
    initInstance({xhr_headers: configuredHeaders}).track(`event`);

    expect(configuredHeaders).to.deep.equal({'x-custom': `1`});
  });
});
