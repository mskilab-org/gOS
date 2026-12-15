import React, { PureComponent } from "react";
import { Typography } from "antd";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import {
  caseReviewEvents,
  getCaseReviewStorageKey,
  isSignOutEnabled,
  readCaseReviewStatus,
} from "../../helpers/caseReviewStatus";

export default class CaseSignedOutLabel extends PureComponent {
  getKey = () => getCaseReviewStorageKey({ ...this.props.record, userId: getCurrentUserId() });

  refresh = () => this.forceUpdate();

  handleSignedOutChange = key => {
    if (key === this.getKey()) this.refresh();
  };

  componentDidMount() {
    caseReviewEvents.on("signedOutChanged", this.handleSignedOutChange);
    userAuthRepository.emitter.on("userChanged", this.refresh);
    window.addEventListener("storage", this.refresh);
  }

  componentWillUnmount() {
    caseReviewEvents.off("signedOutChanged", this.handleSignedOutChange);
    userAuthRepository.emitter.off("userChanged", this.refresh);
    window.removeEventListener("storage", this.refresh);
  }

  render() {
    if (!isSignOutEnabled(this.props.record, this.props.datasets)) return null;
    if (!readCaseReviewStatus(this.getKey()).signedOut) return null;
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12, flex: "none", whiteSpace: "nowrap" }}>
        {this.props.children}
      </Typography.Text>
    );
  }
}
