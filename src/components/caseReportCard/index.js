import React, { Component } from "react";
import { Card, Checkbox, message } from "antd";
import { withTranslation } from "react-i18next";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import {
  getCaseReviewStorageKey,
  readCaseReviewStatus,
  saveCaseReviewStatus,
} from "../../helpers/caseReviewStatus";

export class CaseReportCard extends Component {
  constructor(props) {
    super(props);
    const storageKey = this.getStorageKey();
    this.state = { storageKey, status: readCaseReviewStatus(storageKey) };
  }

  getStorageKey = () => getCaseReviewStorageKey({
    ...this.props.record,
    userId: getCurrentUserId(),
  });

  restoreStatus = () => {
    const storageKey = this.getStorageKey();
    this.setState({ storageKey, status: readCaseReviewStatus(storageKey) });
  };

  componentDidMount() {
    userAuthRepository.emitter.on("userChanged", this.restoreStatus);
    window.addEventListener("storage", this.handleStorage);
    window.addEventListener("focus", this.restoreStatus);
    this.restoreStatus();
  }

  componentDidUpdate() {
    if (this.state.storageKey !== this.getStorageKey()) this.restoreStatus();
  }

  componentWillUnmount() {
    userAuthRepository.emitter.off("userChanged", this.restoreStatus);
    window.removeEventListener("storage", this.handleStorage);
    window.removeEventListener("focus", this.restoreStatus);
  }

  handleStorage = (event) => {
    if (!event.key || event.key === this.state.storageKey ||
      this.state.storageKey !== this.getStorageKey()) this.restoreStatus();
  };

  stopPropagation = (event) => event.stopPropagation();

  handleSignedOutChange = (event) => {
    event.stopPropagation();
    const storageKey = this.getStorageKey();
    if (!storageKey || storageKey !== this.state.storageKey) return;
    const signedOut = event.target.checked;
    const saved = saveCaseReviewStatus(storageKey, "signedOut", signedOut);
    this.setState(previous => ({
      status: { ...(saved ? readCaseReviewStatus(storageKey) : previous.status), signedOut },
    }));
    if (!saved) {
      message.warning(this.props.t("containers.list-view.case-status.save-failed"));
    }
  };

  render() {
    const { record, t, i18n, tReady, children, className = "", ...cardProps } = this.props;
    const { storageKey, status } = this.state;
    return (
      <Card
        {...cardProps}
        className={[className, status.viewed && "case-report-card-viewed"].filter(Boolean).join(" ")}
      >
        {children}
        <div
          className="case-report-status"
          onClick={this.stopPropagation}
          onKeyDown={this.stopPropagation}
        >
          <Checkbox
            checked={status.signedOut}
            disabled={!storageKey}
            onChange={this.handleSignedOutChange}
            title={t("containers.list-view.case-status.description")}
          >
            {t("containers.list-view.case-status.signed-out")}
          </Checkbox>
        </div>
      </Card>
    );
  }
}

export default withTranslation("common")(CaseReportCard);
