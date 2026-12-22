export default {
  id: 'schneider-dali-gateway',
  name: 'Schneider DALI Gateway',
  maker: 'M-0064',
  makerName: 'Schneider Electric',
  devices: [
    { application: 'M-0064_A-7312-40', text: 'SpaceLogic KNX DALI Gateway Basic Plus, 1 channel (V4.0)' },
  ],
  tab: { title: 'DALI', icon: 'lightbulb-group-outline' },
  load: async () => {
    const { mountDali } = await import('./ui/view.js');
    return { mount: (host, context) => mountDali(host, context) };
  },
};
