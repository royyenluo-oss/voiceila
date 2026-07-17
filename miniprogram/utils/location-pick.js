const { request } = require("../../utils/request");

function postLocationPick(pickId, result) {
  return request({
    url: "/api/mp/location-pick",
    method: "POST",
    data: {
      pickId,
      poiName: result.name || "",
      address: result.address || result.name || "",
      latitude: result.latitude,
      longitude: result.longitude,
    },
  });
}

module.exports = {
  postLocationPick,
};
